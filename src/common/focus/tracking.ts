// Pure time model for focus check-in. Between two browser events the set of
// counted targets is constant, so each event closes the previous set at "now"
// and spreads its time over clock minutes. The background only gathers a
// snapshot and stores the result.

import type { FocusCategory } from '../types';
import { BROWSER_DOMAIN, domainFromUrl } from './domain';

export const MINUTE_MS = 60_000;

// The heartbeat alarm runs every minute. A larger gap means the worker or the
// computer was asleep, and only the first minute after the last heartbeat is
// trusted (NFR-5: lose at most 1 minute).
export const HEARTBEAT_MS = MINUTE_MS;
export const RECOVERY_GAP_MS = 90_000;

export type IdleState = 'active' | 'idle' | 'locked';
export type TargetKind = 'focused' | 'audible';

export interface FocusTab {
  tabId: number;
  windowId: number;
  url?: string;
  // Already cleaned and redacted (titles.ts), because the open segment is
  // saved to storage on every event.
  title?: string;
  incognito: boolean;
  audible: boolean;
}

export interface FocusSnapshot {
  // null when Chrome has lost focus to another app.
  focusedWindowId: number | null;
  idleState: IdleState;
  // The active tab of every window. Inactive tabs never count (FR-1).
  activeTabs: FocusTab[];
  trackIncognito: boolean;
}

export interface FocusTarget {
  domain: string;
  kind: TargetKind;
  title?: string;
}

export interface TrackerState {
  targets: FocusTarget[];
  // Start of the open segment, or null before the first event.
  since: number | null;
  lastHeartbeatAt: number;
}

export const EMPTY_TRACKER: TrackerState = { targets: [], since: null, lastHeartbeatAt: 0 };

export interface DomainUsage {
  f: number; // focused ms
  a: number; // audible ms
}

// One bucket per clock minute (or per hour after rollup). active is clock
// time with at least one counted target; the category totals add focused and
// audible time, so they can be higher than active (FR-4, FR-17).
export interface UsageBucket {
  active: number;
  distracting: number;
  work: number;
  neutral: number;
  d: Record<string, DomainUsage>;
}

// domain -> page title -> time. Kept apart from UsageBucket because titles
// have a shorter retention than the domain totals (PT-7).
export type TitleUsage = Record<string, Record<string, DomainUsage>>;

export interface MinuteDelta {
  minute: number; // Epoch minute: Math.floor(ms / 60000)
  bucket: UsageBucket;
  titles?: TitleUsage;
}

export type Classifier = (domain: string, at: number) => FocusCategory;

export function emptyBucket(): UsageBucket {
  return { active: 0, distracting: 0, work: 0, neutral: 0, d: {} };
}

export function countedTargets(snapshot: FocusSnapshot): FocusTarget[] {
  if (snapshot.idleState === 'locked') return [];
  const out: FocusTarget[] = [];
  const seen = new Set<string>();
  for (const tab of snapshot.activeTabs) {
    if (tab.incognito && !snapshot.trackIncognito) continue;
    const domain = domainFromUrl(tab.url);
    // New tab, settings and extension pages (this dashboard too) say nothing
    // about focus, so time there counts as if Chrome were in the background.
    if (!domain || domain === BROWSER_DOMAIN) continue;
    const focused =
      snapshot.focusedWindowId !== null &&
      tab.windowId === snapshot.focusedWindowId &&
      snapshot.idleState === 'active';
    // A focused tab that also plays audio counts once, as focused.
    const kind: TargetKind | null = focused ? 'focused' : tab.audible ? 'audible' : null;
    if (!kind) continue;
    const key = `${kind}|${domain}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(tab.title ? { domain, kind, title: tab.title } : { domain, kind });
  }
  return out;
}

interface MinuteAcc {
  bucket: UsageBucket;
  titles: TitleUsage | null;
}

function addSpan(
  byMinute: Map<number, MinuteAcc>,
  targets: FocusTarget[],
  start: number,
  end: number,
  classify: Classifier,
): void {
  if (targets.length === 0 || end <= start) return;
  let t = start;
  while (t < end) {
    const minute = Math.floor(t / MINUTE_MS);
    const next = Math.min(end, (minute + 1) * MINUTE_MS);
    const ms = next - t;
    let acc = byMinute.get(minute);
    if (!acc) {
      acc = { bucket: emptyBucket(), titles: null };
      byMinute.set(minute, acc);
    }
    const bucket = acc.bucket;
    bucket.active += ms;
    for (const target of targets) {
      const usage = bucket.d[target.domain] ?? { f: 0, a: 0 };
      if (target.kind === 'focused') usage.f += ms;
      else usage.a += ms;
      bucket.d[target.domain] = usage;
      bucket[classify(target.domain, minute * MINUTE_MS)] += ms;
      if (target.title) {
        acc.titles ??= {};
        const perDomain = (acc.titles[target.domain] ??= {});
        const tu = perDomain[target.title] ?? { f: 0, a: 0 };
        if (target.kind === 'focused') tu.f += ms;
        else tu.a += ms;
        perDomain[target.title] = tu;
      }
    }
    t = next;
  }
}

function toDeltas(byMinute: Map<number, MinuteAcc>): MinuteDelta[] {
  return [...byMinute.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, acc]) => (acc.titles ? { minute, bucket: acc.bucket, titles: acc.titles } : { minute, bucket: acc.bucket }));
}

// Closes the open segment at `now` and opens a new one with `next`. A tab,
// URL or window change is just another call with different targets (FR-5).
export function advance(
  state: TrackerState,
  now: number,
  next: FocusTarget[],
  classify: Classifier,
): { state: TrackerState; deltas: MinuteDelta[] } {
  const byMinute = new Map<number, MinuteAcc>();
  let since = state.since;
  let targets = state.targets;
  if (since !== null && now - state.lastHeartbeatAt > RECOVERY_GAP_MS) {
    // Missed heartbeats: count only one heartbeat past the last one we saw.
    const cap = Math.max(since, state.lastHeartbeatAt + HEARTBEAT_MS);
    addSpan(byMinute, targets, since, Math.min(cap, now), classify);
    since = now;
    targets = [];
  }
  // A clock that moved backwards would make negative time; restart there.
  if (since !== null && now > since) addSpan(byMinute, targets, since, now, classify);
  return {
    state: { targets: next, since: now, lastHeartbeatAt: now },
    deltas: toDeltas(byMinute),
  };
}

export function mergeBucket(into: UsageBucket, add: UsageBucket): UsageBucket {
  const d: Record<string, DomainUsage> = { ...into.d };
  for (const [domain, usage] of Object.entries(add.d)) {
    const cur = d[domain] ?? { f: 0, a: 0 };
    d[domain] = { f: cur.f + usage.f, a: cur.a + usage.a };
  }
  return {
    active: into.active + add.active,
    distracting: into.distracting + add.distracting,
    work: into.work + add.work,
    neutral: into.neutral + add.neutral,
    d,
  };
}
