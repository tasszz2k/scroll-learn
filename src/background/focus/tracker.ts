// Chrome glue for focus tracking. Every browser event takes a fresh snapshot
// and runs the pure advance() step. State is saved after each step, because
// the MV3 service worker can stop between any two events (NFR-4).

import type { Settings } from '../../common/types';
import * as storage from '../../common/storage';
import { classify } from '../../common/focus/classify';
import type { FocusSnapshot, IdleState } from '../../common/focus/tracking';
import { advance, countedTargets } from '../../common/focus/tracking';
import { addFocusDeltas, getTrackerState, saveTrackerState } from '../../common/focus/store';
import { domainFromUrl } from '../../common/focus/domain';
import { processTitle } from '../../common/focus/titles';

export const ALARM_FOCUS_TICK = 'focus_tick';

const MIN_IDLE_SEC = 15;
const MAX_IDLE_SEC = 300;

export function idleSeconds(settings: Settings): number {
  const s = Math.round(settings.focusIdleTimeoutSec);
  if (!Number.isFinite(s)) return 60;
  return Math.min(MAX_IDLE_SEC, Math.max(MIN_IDLE_SEC, s));
}

// Incognito titles are never stored, even when incognito time is (PT-6).
function tabTitle(tab: chrome.tabs.Tab, settings: Settings): string | undefined {
  if (tab.incognito) return undefined;
  const domain = domainFromUrl(tab.url);
  if (!domain) return undefined;
  return processTitle(tab.title, tab.url, domain, settings.focusTitleRules ?? []) ?? undefined;
}

async function takeSnapshot(settings: Settings): Promise<FocusSnapshot> {
  const [windows, tabs, idleState] = await Promise.all([
    chrome.windows.getAll(),
    chrome.tabs.query({ active: true }),
    chrome.idle.queryState(idleSeconds(settings)) as Promise<IdleState>,
  ]);
  const focused = windows.find(w => w.focused);
  return {
    focusedWindowId: focused?.id ?? null,
    idleState,
    activeTabs: tabs
      .filter(t => t.id !== undefined)
      .map(t => ({
        tabId: t.id as number,
        windowId: t.windowId,
        url: t.url,
        title: tabTitle(t, settings),
        incognito: t.incognito,
        audible: Boolean(t.audible),
      })),
    trackIncognito: settings.focusTrackIncognito,
  };
}

let trackerQueue: Promise<unknown> = Promise.resolve();

// Serializes read-advance-save, so two events that arrive together cannot
// both close the same open segment.
export function runTracker<T>(fn: () => Promise<T>): Promise<T> {
  const run = trackerQueue.then(fn);
  trackerQueue = run.catch(err => console.warn('[ScrollLearn] focus tracker step failed:', err));
  return run;
}

async function step(): Promise<void> {
  const settings = await storage.getSettings();
  const now = Date.now();
  const snapshot = settings.focusEnabled ? await takeSnapshot(settings) : null;
  const targets = snapshot ? countedTargets(snapshot) : [];
  const state = await getTrackerState();
  const result = advance(state, now, targets, (domain, at) => classify(domain, at, settings));
  await addFocusDeltas(result.deltas, settings.focusRetentionDays, now, settings.focusTitleRetentionDays);
  await saveTrackerState(result.state);
}

export function flushFocus(): Promise<void> {
  return runTracker(step);
}

function onEvent(): void {
  void flushFocus();
}

// Chat sites flash an unread counter in the title every second. Title-only
// changes therefore flush at most once per TITLE_FLUSH_MS, which costs at
// most that much time on the old title.
const TITLE_FLUSH_MS = 2_000;
let titleTimer: ReturnType<typeof setTimeout> | null = null;

function onTitleEvent(): void {
  if (titleTimer !== null) return;
  titleTimer = setTimeout(() => {
    titleTimer = null;
    onEvent();
  }, TITLE_FLUSH_MS);
}

export async function applyIdleInterval(): Promise<void> {
  const settings = await storage.getSettings();
  chrome.idle.setDetectionInterval(idleSeconds(settings));
}

// Listeners are added synchronously at worker start, so Chrome can wake the
// worker for these events after it stops.
export function initFocusTracker(): void {
  chrome.tabs.onActivated.addListener(onEvent);
  chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
    if (!tab.active) return;
    if (changeInfo.url !== undefined || changeInfo.audible !== undefined) onEvent();
    // A title change is a new segment, for example the next video in a
    // single-page app such as YouTube (PT-2).
    else if (changeInfo.title !== undefined) onTitleEvent();
  });
  chrome.tabs.onRemoved.addListener(onEvent);
  chrome.tabs.onReplaced.addListener(onEvent);
  chrome.windows.onFocusChanged.addListener(onEvent);
  chrome.windows.onRemoved.addListener(onEvent);
  chrome.idle.onStateChanged.addListener(onEvent);

  void chrome.alarms.get(ALARM_FOCUS_TICK).then(alarm => {
    if (!alarm) chrome.alarms.create(ALARM_FOCUS_TICK, { periodInMinutes: 1 });
  });
  void applyIdleInterval().catch(() => undefined);
  onEvent();
}
