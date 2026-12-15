// Check-in and hourly notifications. One one-shot alarm sits on the next
// clock boundary; because the interval divides 60, the hourly summary is
// simply the boundary at :00.

import type { Settings } from '../../common/types';
import * as storage from '../../common/storage';
import { localDateKey, sumRange } from '../../common/focus/aggregate';
import { classify } from '../../common/focus/classify';
import type { CheckinNotice, CheckinResult, FocusGuess } from '../../common/focus/checkin';
import {
  buildAskFirst,
  buildCheckin,
  buildHourly,
  isHourBoundary,
  isSuppressed,
  nextBoundary,
  normalizeInterval,
  revealWithGuess,
  windowStart,
} from '../../common/focus/checkin';
import { domainFromUrl } from '../../common/focus/domain';
import { getCheckinState, getFocusDays, getTitleDays, updateCheckinState } from '../../common/focus/store';
import { sumTitleRange } from '../../common/focus/titles';
import type { TitleUsage } from '../../common/focus/tracking';
import { MINUTE_MS } from '../../common/focus/tracking';
import { flushFocus } from './tracker';

export const ALARM_FOCUS_CHECKIN = 'focus_checkin';

const CHECKIN_PREFIX = 'focus-checkin-';
const HOURLY_PREFIX = 'focus-hourly-';
const ASK_PREFIX = 'focus-ask-';
export const SNOOZE_MINUTES = 30;

// A boundary seen this long after the fact (sleep, Chrome closed) is stale:
// a notice about a window from an hour ago is noise.
const STALE_AFTER_MS = 2 * MINUTE_MS;

function iconUrl(): string {
  return chrome.runtime.getURL('icons/icon128.png');
}

export async function scheduleCheckin(settings?: Settings): Promise<void> {
  const s = settings ?? (await storage.getSettings());
  await chrome.alarms.create(ALARM_FOCUS_CHECKIN, { when: nextBoundary(Date.now(), s.focusIntervalMin) });
}

// Keeps an existing alarm unless it sits after the next boundary (the
// interval got shorter while the worker was stopped). An alarm that is due
// now is kept, because the worker may be waking up to deliver it.
export async function ensureCheckinAlarm(): Promise<void> {
  const settings = await storage.getSettings();
  const alarm = await chrome.alarms.get(ALARM_FOCUS_CHECKIN);
  const expected = nextBoundary(Date.now(), settings.focusIntervalMin);
  if (!alarm || alarm.scheduledTime > expected + MINUTE_MS) await scheduleCheckin(settings);
}

async function windowBucket(start: number, end: number) {
  const dates = [...new Set([localDateKey(start), localDateKey(end - 1)])];
  const days = await getFocusDays(dates);
  return sumRange(Object.values(days), start, end);
}

// Titles are read only when the user turned them on for notifications.
async function windowTitles(settings: Settings, start: number, end: number): Promise<TitleUsage | undefined> {
  if (!settings.focusTitlesInNotifications) return undefined;
  const dates = [...new Set([localDateKey(start), localDateKey(end - 1)])];
  const days = await getTitleDays(dates);
  return sumTitleRange(Object.values(days), start, end);
}

// The callback form, because this is the only way to read
// chrome.runtime.lastError; without it a failed create is silent.
function notify(id: string, options: chrome.notifications.NotificationOptions<true>): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.notifications.create(id, options, () => {
      const err = chrome.runtime.lastError;
      if (err) reject(new Error(err.message ?? 'Notification failed'));
      else resolve();
    });
  });
}

function showCheckin(id: string, notice: CheckinNotice): Promise<void> {
  return notify(id, {
    type: 'basic',
    iconUrl: iconUrl(),
    title: notice.title,
    message: notice.message,
    buttons: [{ title: 'Back to work' }, { title: `Snooze ${SNOOZE_MINUTES} min` }],
    requireInteraction: notice.requireInteraction,
    priority: notice.kind === 'warning' || notice.kind === 'escalated' ? 2 : 0,
  });
}

function recordResult(result: CheckinResult): Promise<unknown> {
  if (result.outcome === 'error') console.warn('[ScrollLearn] focus check-in failed:', result.detail);
  return updateCheckinState(s => ({ ...s, lastResult: result }));
}

function skipReason(suppressed: boolean, stale: boolean, snoozed: boolean): string {
  if (stale) return 'the window ended while Chrome was asleep or closed';
  if (suppressed) return snoozed ? 'snoozed' : 'quiet hours';
  return 'less than 1 min of active time in the window';
}

export async function handleCheckinAlarm(): Promise<void> {
  await flushFocus();
  const settings = await storage.getSettings();
  await scheduleCheckin(settings);
  if (!settings.focusEnabled) return;

  const now = Date.now();
  const n = normalizeInterval(settings.focusIntervalMin);
  const end = windowStart(now, n);
  const state = await getCheckinState();
  if (end <= state.lastWindowEnd) return;
  const stale = now - end > STALE_AFTER_MS;
  const suppressed = isSuppressed(end, state, settings.focusQuietHours);

  const start = end - n * MINUTE_MS;
  // The id names the window, so a click can open exactly this window.
  const key = `${start}-${end}`;
  const bucket = await windowBucket(start, end);
  const titles = await windowTitles(settings, start, end);
  const notice = buildCheckin(bucket, settings, state.warningStreak, suppressed || stale, titles);
  const hourly = settings.focusHourlySummary && isHourBoundary(end) && end > state.lastHourlyEnd && !suppressed && !stale;
  const ask = settings.focusAskFirst && notice.kind !== 'skip';

  await updateCheckinState(s => ({
    ...s,
    lastWindowEnd: end,
    lastHourlyEnd: isHourBoundary(end) ? end : s.lastHourlyEnd,
    warningStreak: notice.warningStreak,
    pendingAsk: ask ? { id: `${ASK_PREFIX}${key}`, notice } : s.pendingAsk,
  }));

  if (notice.kind === 'skip') {
    await recordResult({ at: end, outcome: 'skipped', detail: skipReason(suppressed, stale, state.snoozeUntil > end) });
  } else {
    try {
      if (ask) {
        const q = buildAskFirst(n);
        await notify(`${ASK_PREFIX}${key}`, {
          type: 'basic',
          iconUrl: iconUrl(),
          title: q.title,
          message: q.message,
          buttons: [{ title: 'Mostly work' }, { title: 'Got distracted' }],
          requireInteraction: notice.requireInteraction,
          priority: 1,
        });
      } else {
        await showCheckin(`${CHECKIN_PREFIX}${key}`, notice);
      }
      await recordResult({ at: end, outcome: 'shown', detail: notice.title });
    } catch (error) {
      await recordResult({ at: end, outcome: 'error', detail: String(error) });
    }
  }

  if (hourly) {
    const h = buildHourly(
      await windowBucket(end - 60 * MINUTE_MS, end),
      await windowTitles(settings, end - 60 * MINUTE_MS, end),
    );
    if (h) {
      await notify(`${HOURLY_PREFIX}${end - 60 * MINUTE_MS}-${end}`, {
        type: 'basic',
        iconUrl: iconUrl(),
        title: h.title,
        message: h.message,
        priority: 0,
      }).catch(error => recordResult({ at: end, outcome: 'error', detail: String(error) }));
    }
  }
}

export interface FocusStatus {
  permission: string;
  nextCheckinAt: number | null;
  lastResult: CheckinResult | null;
}

export async function getFocusStatus(): Promise<FocusStatus> {
  const [permission, alarm, state] = await Promise.all([
    new Promise<string>(resolve => chrome.notifications.getPermissionLevel(resolve)),
    chrome.alarms.get(ALARM_FOCUS_CHECKIN),
    getCheckinState(),
  ]);
  return { permission, nextCheckinAt: alarm?.scheduledTime ?? null, lastResult: state.lastResult };
}

export function sendTestNotification(): Promise<void> {
  return notify(`${HOURLY_PREFIX}test-${Date.now()}`, {
    type: 'basic',
    iconUrl: iconUrl(),
    title: 'ScrollLearn test notification',
    message: 'Check-in notifications can reach you.',
    priority: 2,
  });
}

async function reveal(id: string, guess: FocusGuess | null): Promise<void> {
  const state = await getCheckinState();
  chrome.notifications.clear(id);
  if (!state.pendingAsk || state.pendingAsk.id !== id) return;
  const notice = guess ? revealWithGuess(state.pendingAsk.notice, guess) : state.pendingAsk.notice;
  await updateCheckinState(s => ({ ...s, pendingAsk: null }));
  await showCheckin(id.replace(ASK_PREFIX, CHECKIN_PREFIX), notice).catch(error =>
    recordResult({ at: Date.now(), outcome: 'error', detail: String(error) }),
  );
}

export async function snoozeFocus(minutes: number): Promise<number> {
  const until = minutes > 0 ? Date.now() + minutes * MINUTE_MS : 0;
  await updateCheckinState(s => ({ ...s, snoozeUntil: until, warningStreak: minutes > 0 ? 0 : s.warningStreak }));
  return until;
}

// "Back to work" brings the most recently used Work tab forward. When no tab
// is in the Work category it only closes the notification.
async function backToWork(): Promise<void> {
  await updateCheckinState(s => ({ ...s, warningStreak: 0 }));
  const settings = await storage.getSettings();
  const now = Date.now();
  const tabs = await chrome.tabs.query({});
  const work = tabs
    .filter(t => {
      const domain = domainFromUrl(t.url);
      return t.id !== undefined && domain !== null && classify(domain, now, settings) === 'work';
    })
    .sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0))[0];
  if (!work?.id) return;
  await chrome.tabs.update(work.id, { active: true });
  await chrome.windows.update(work.windowId, { focused: true });
}

// Chrome does not raise its window for an extension notification click, so a
// plain tabs.create opens the tab behind other apps or in a minimized window.
// With no window open at all, tabs.create fails, so open a new window instead.
async function openStats(notificationId: string): Promise<void> {
  const span = /(\d+)-(\d+)$/.exec(notificationId);
  const url = chrome.runtime.getURL('index.html') + (span ? `#stats:focus:${span[1]}-${span[2]}` : '#stats:focus');
  const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  if (win?.id === undefined) {
    await chrome.windows.create({ url, focused: true });
    return;
  }
  await chrome.tabs.create({ windowId: win.id, url, active: true });
  await chrome.windows.update(win.id, win.state === 'minimized' ? { focused: true, state: 'normal' } : { focused: true });
}

function isFocusNotification(id: string): boolean {
  return id.startsWith(CHECKIN_PREFIX) || id.startsWith(HOURLY_PREFIX) || id.startsWith(ASK_PREFIX);
}

export function initFocusNotifier(): void {
  chrome.notifications.onButtonClicked.addListener((id, buttonIndex) => {
    if (!isFocusNotification(id)) return;
    if (id.startsWith(ASK_PREFIX)) {
      void reveal(id, buttonIndex === 0 ? 'work' : 'distracted');
      return;
    }
    chrome.notifications.clear(id);
    if (buttonIndex === 0) void backToWork();
    else void snoozeFocus(SNOOZE_MINUTES);
  });
  chrome.notifications.onClicked.addListener(id => {
    if (!isFocusNotification(id)) return;
    if (id.startsWith(ASK_PREFIX)) {
      void reveal(id, null);
      return;
    }
    chrome.notifications.clear(id);
    void openStats(id).catch(err => console.warn('[ScrollLearn] open stats from notification failed:', err));
  });
  void ensureCheckinAlarm().catch(err => console.warn('[ScrollLearn] focus alarm setup failed:', err));
}
