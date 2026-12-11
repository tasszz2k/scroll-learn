// Pure aggregation for focus check-in: per-day records, window and day
// summaries, and the day / week / month reports.

import type { FocusReportRange } from '../types';
import type { MinuteDelta, UsageBucket } from './tracking';
import { MINUTE_MS, emptyBucket, mergeBucket } from './tracking';

// minutes is keyed by epoch minute and kept only for recent days (check-in
// windows and the longest session need it). hours is keyed by local hour
// "0".."23" and is kept for the whole retention period.
export interface FocusDay {
  date: string;
  total: UsageBucket;
  hours: Record<string, UsageBucket>;
  minutes?: Record<string, UsageBucket>;
}

export interface TopDomain {
  domain: string;
  ms: number;
  focusedMs: number;
  audibleMs: number;
}

export interface TopTitle {
  title: string;
  ms: number;
  focusedMs: number;
  audibleMs: number;
}

export interface FocusDaySummary {
  date: string;
  total: UsageBucket;
  top: TopDomain[];
  longestDistractingMs: number;
}

export interface FocusReportBar {
  key: string; // Hour "0".."23" for the day view, date key otherwise
  active: number;
  distracting: number;
  work: number;
  neutral: number;
}

export interface FocusReport {
  range: FocusReportRange;
  start: string; // First date of the period
  end: string; // Last date of the period (inclusive)
  bars: FocusReportBar[];
  total: UsageBucket;
  previous: UsageBucket;
  top: TopDomain[];
  // Page titles of the top domains, filled in by the background from the
  // title days (PT-4). Titles have their own, shorter retention.
  titles?: Record<string, TopTitle[]>;
  titleRetentionDays?: number;
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function localDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dateKeyToMs(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function addDays(key: string, n: number): string {
  const [y, m, d] = key.split('-').map(Number);
  return localDateKey(new Date(y, m - 1, d + n).getTime());
}

export function emptyDay(date: string): FocusDay {
  return { date, total: emptyBucket(), hours: {}, minutes: {} };
}

// Adds minute deltas to their local days. Returns only the days it changed.
export function applyDeltas(
  days: Record<string, FocusDay | undefined>,
  deltas: MinuteDelta[],
): Record<string, FocusDay> {
  const changed: Record<string, FocusDay> = {};
  for (const { minute, bucket } of deltas) {
    const at = minute * MINUTE_MS;
    const date = localDateKey(at);
    const base = changed[date] ?? days[date] ?? emptyDay(date);
    const hour = String(new Date(at).getHours());
    const minutes = { ...(base.minutes ?? {}) };
    const mKey = String(minute);
    minutes[mKey] = mergeBucket(minutes[mKey] ?? emptyBucket(), bucket);
    changed[date] = {
      date,
      total: mergeBucket(base.total, bucket),
      hours: { ...base.hours, [hour]: mergeBucket(base.hours[hour] ?? emptyBucket(), bucket) },
      minutes,
    };
  }
  return changed;
}

export function sumBuckets(buckets: Iterable<UsageBucket>): UsageBucket {
  let out = emptyBucket();
  for (const b of buckets) out = mergeBucket(out, b);
  return out;
}

// Sums minute buckets in [start, end) across the given days.
export function sumRange(days: Iterable<FocusDay | undefined>, start: number, end: number): UsageBucket {
  const from = Math.floor(start / MINUTE_MS);
  const to = Math.floor(end / MINUTE_MS);
  const picked: UsageBucket[] = [];
  for (const day of days) {
    if (!day?.minutes) continue;
    for (const [key, bucket] of Object.entries(day.minutes)) {
      const m = Number(key);
      if (m >= from && m < to) picked.push(bucket);
    }
  }
  return sumBuckets(picked);
}

// Reports list a domain or page only from this much time. Shorter visits (tab
// switches, redirects, loading titles) are noise; their time still counts in
// the totals.
export const MIN_LISTED_MS = MINUTE_MS;

export function topDomains(bucket: UsageBucket, n: number): TopDomain[] {
  return Object.entries(bucket.d)
    .map(([domain, u]) => ({ domain, ms: u.f + u.a, focusedMs: u.f, audibleMs: u.a }))
    .filter(t => t.ms > 0)
    .sort((a, b) => b.ms - a.ms || a.domain.localeCompare(b.domain))
    .slice(0, n);
}

// A Distracting session is a run of minutes with at least 30s of Distracting
// time each. One quiet minute does not break the run, so a quick glance at
// another tab still reads as one session.
const SESSION_MINUTE_MIN_MS = 30_000;
const SESSION_MAX_GAP_MIN = 1;

export function longestDistractingSession(minutes: Record<string, UsageBucket> | undefined): number {
  if (!minutes) return 0;
  const hits = Object.entries(minutes)
    .filter(([, b]) => b.distracting >= SESSION_MINUTE_MIN_MS)
    .map(([k, b]) => ({ minute: Number(k), ms: Math.min(b.distracting, MINUTE_MS) }))
    .sort((a, b) => a.minute - b.minute);
  let best = 0;
  let run = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (const h of hits) {
    run = h.minute - last - 1 <= SESSION_MAX_GAP_MIN ? run + h.ms : h.ms;
    last = h.minute;
    best = Math.max(best, run);
  }
  return best;
}

export function summarizeDay(day: FocusDay | undefined, date: string): FocusDaySummary {
  const d = day ?? emptyDay(date);
  return {
    date,
    total: d.total,
    top: topDomains(d.total, 5),
    longestDistractingMs: longestDistractingSession(d.minutes),
  };
}

// Weeks start on Monday, like the study stats.
export function periodDates(range: FocusReportRange, anchor: string): string[] {
  if (range === 'day') return [anchor];
  if (range === 'week') {
    const dow = (new Date(dateKeyToMs(anchor)).getDay() + 6) % 7;
    const monday = addDays(anchor, -dow);
    return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  }
  const [y, m] = anchor.split('-').map(Number);
  const count = new Date(y, m, 0).getDate();
  return Array.from({ length: count }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
}

export function previousAnchor(range: FocusReportRange, anchor: string): string {
  if (range === 'day') return addDays(anchor, -1);
  if (range === 'week') return addDays(anchor, -7);
  const [y, m] = anchor.split('-').map(Number);
  return localDateKey(new Date(y, m - 2, 1).getTime());
}

export function nextAnchor(range: FocusReportRange, anchor: string): string {
  if (range === 'day') return addDays(anchor, 1);
  if (range === 'week') return addDays(anchor, 7);
  const [y, m] = anchor.split('-').map(Number);
  return localDateKey(new Date(y, m, 1).getTime());
}

// All dates a report reads: its own period plus the previous one.
export function reportDates(range: FocusReportRange, anchor: string): string[] {
  return [...periodDates(range, previousAnchor(range, anchor)), ...periodDates(range, anchor)];
}

function toBar(key: string, b: UsageBucket | undefined): FocusReportBar {
  return {
    key,
    active: b?.active ?? 0,
    distracting: b?.distracting ?? 0,
    work: b?.work ?? 0,
    neutral: b?.neutral ?? 0,
  };
}

export function buildReport(
  range: FocusReportRange,
  anchor: string,
  days: Record<string, FocusDay | undefined>,
): FocusReport {
  const dates = periodDates(range, anchor);
  const total = sumBuckets(dates.map(k => days[k]?.total ?? emptyBucket()));
  const previous = sumBuckets(
    periodDates(range, previousAnchor(range, anchor)).map(k => days[k]?.total ?? emptyBucket()),
  );
  const bars =
    range === 'day'
      ? Array.from({ length: 24 }, (_, h) => toBar(String(h), days[anchor]?.hours[String(h)]))
      : dates.map(k => toBar(k, days[k]?.total));
  return {
    range,
    start: dates[0],
    end: dates[dates.length - 1],
    bars,
    total,
    previous,
    top: topDomains(total, 10),
  };
}
