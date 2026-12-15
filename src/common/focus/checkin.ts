// Pure check-in rules: clock-aligned windows and what each notification says.
// The background only reads the window totals and shows the result.

import type { FocusTimeRange, Settings } from '../types';
import { FOCUS_INTERVALS } from '../types';
import { inTimeRange, minuteOfDay } from './classify';
import type { TopDomain } from './aggregate';
import { topDomains } from './aggregate';
import type { TitleUsage, UsageBucket } from './tracking';
import { MINUTE_MS } from './tracking';

// Below this much active time a window is not worth a notification (FR-13).
export const MIN_ACTIVE_MS = MINUTE_MS;

export type CheckinKind = 'skip' | 'positive' | 'normal' | 'warning' | 'escalated';

export interface CheckinNotice {
  kind: CheckinKind;
  title: string;
  message: string;
  requireInteraction: boolean;
  warningStreak: number;
}

export interface CheckinState {
  lastWindowEnd: number;
  lastHourlyEnd: number;
  warningStreak: number;
  snoozeUntil: number;
  // The real check-in held back while the "What did you do?" question shows.
  // Stored, because the service worker can stop before the user answers.
  pendingAsk: { id: string; notice: CheckinNotice } | null;
  // Shown in Settings, because a skipped or blocked notification is
  // otherwise invisible to the user.
  lastResult: CheckinResult | null;
}

export interface CheckinResult {
  at: number;
  outcome: 'shown' | 'skipped' | 'error';
  detail: string;
}

export const EMPTY_CHECKIN: CheckinState = {
  lastWindowEnd: 0,
  lastHourlyEnd: 0,
  warningStreak: 0,
  snoozeUntil: 0,
  pendingAsk: null,
  lastResult: null,
};

export type CheckinSettings = Pick<
  Settings,
  'focusIntervalMin' | 'focusThresholdMin' | 'focusEscalation' | 'focusQuietHours'
>;

export function normalizeInterval(n: number): number {
  return (FOCUS_INTERVALS as readonly number[]).includes(n) ? n : 15;
}

// Windows start at multiples of N minutes past the local hour, so N = 15
// gives :00, :15, :30 and :45 (FR-11).
export function windowStart(now: number, intervalMin: number): number {
  const n = normalizeInterval(intervalMin);
  const d = new Date(now);
  d.setMinutes(d.getMinutes() - (d.getMinutes() % n), 0, 0);
  return d.getTime();
}

export function nextBoundary(now: number, intervalMin: number): number {
  return windowStart(now, intervalMin) + normalizeInterval(intervalMin) * MINUTE_MS;
}

export function isHourBoundary(at: number): boolean {
  const d = new Date(at);
  return d.getMinutes() === 0;
}

export function isQuiet(at: number, ranges: readonly FocusTimeRange[]): boolean {
  const minute = minuteOfDay(at);
  return ranges.some(r => inTimeRange(minute, r));
}

export function isSuppressed(at: number, state: CheckinState, quietHours: readonly FocusTimeRange[]): boolean {
  return state.snoozeUntil > at || isQuiet(at, quietHours);
}

export function formatMinutes(ms: number): string {
  if (ms > 0 && ms < MINUTE_MS) return '<1m';
  const total = Math.round(ms / MINUTE_MS);
  if (total < 60) return `${total}m`;
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

// Notifications are small and can show during a screen share, so a title is
// short and only shows when the setting is on (PT-5).
const NOTICE_TITLE_LENGTH = 40;

function topTitleOf(titles: TitleUsage | undefined, domain: string): string | null {
  const entries = Object.entries(titles?.[domain] ?? {});
  if (entries.length === 0) return null;
  const [title] = entries.sort((a, b) => b[1].f + b[1].a - (a[1].f + a[1].a))[0];
  const chars = Array.from(title);
  return chars.length > NOTICE_TITLE_LENGTH ? `${chars.slice(0, NOTICE_TITLE_LENGTH - 3).join('').trim()}...` : title;
}

// One site per line: the macOS banner shows only about two lines before it
// cuts the body, and a single comma-joined sentence wraps mid-title there.
function formatTop(top: TopDomain[], titles?: TitleUsage): string {
  return top
    .map(t => {
      const title = topTitleOf(titles, t.domain);
      return `${t.domain} ${formatMinutes(t.ms)}${title ? ` - ${title}` : ''}`;
    })
    .join('\n');
}

// Category totals add focused and audible time, so Distracting can be higher
// than the window length. The text never says "16 of 15 min".
function distractingMinutes(bucket: UsageBucket, windowMin: number): number {
  return Math.min(windowMin, Math.round(bucket.distracting / MINUTE_MS));
}

export function buildCheckin(
  bucket: UsageBucket,
  settings: CheckinSettings,
  streak: number,
  suppressed: boolean,
  titles?: TitleUsage,
): CheckinNotice {
  const n = normalizeInterval(settings.focusIntervalMin);
  const skip = (warningStreak: number): CheckinNotice => ({
    kind: 'skip',
    title: '',
    message: '',
    requireInteraction: false,
    warningStreak,
  });
  // Snooze and quiet hours also reset the streak, so the first window after a
  // planned break never starts with an escalation.
  if (suppressed) return skip(0);
  if (bucket.active < MIN_ACTIVE_MS) return skip(0);

  const threshold = Math.max(0, Math.min(n, settings.focusThresholdMin)) * MINUTE_MS;
  const distractedMin = distractingMinutes(bucket, n);
  const top = topDomains(bucket, 3);
  // The result goes in the title, because the body is the part a banner cuts.
  const message = top.length > 0 ? formatTop(top, titles) : `${formatMinutes(bucket.active)} active`;

  if (bucket.distracting >= threshold) {
    const nextStreak = streak + 1;
    const escalate = settings.focusEscalation && nextStreak >= 2;
    return {
      kind: escalate ? 'escalated' : 'warning',
      title: escalate
        ? `Still distracted: ${distractedMin} of ${n} min (${nextStreak} in a row)`
        : `Distracted ${distractedMin} of ${n} min`,
      message,
      requireInteraction: escalate,
      warningStreak: nextStreak,
    };
  }
  if (bucket.distracting === 0) {
    return {
      kind: 'positive',
      title: `Good ${n} minutes, 0 min distracted`,
      message,
      requireInteraction: false,
      warningStreak: 0,
    };
  }
  return {
    kind: 'normal',
    title: `Last ${n} min: ${distractedMin} of ${n} min distracted`,
    message,
    requireInteraction: false,
    warningStreak: 0,
  };
}

// Shown every hour, also when Distracting time is low or zero (FR-21), but
// not for an hour with no active time, where "0m active" only adds noise.
export function buildHourly(bucket: UsageBucket, titles?: TitleUsage): { title: string; message: string } | null {
  if (bucket.active < MIN_ACTIVE_MS) return null;
  const top = topDomains(bucket, 3);
  const parts = [
    `Distracting ${formatMinutes(bucket.distracting)}`,
    `Work ${formatMinutes(bucket.work)}`,
    `Neutral ${formatMinutes(bucket.neutral)}`,
  ];
  const lines = [parts.join(', ')];
  if (top.length > 0) lines.push(formatTop(top, titles));
  return {
    title: `Last hour: ${formatMinutes(bucket.active)} active`,
    message: lines.join('\n'),
  };
}

export type FocusGuess = 'work' | 'distracted';

export function buildAskFirst(intervalMin: number): { title: string; message: string } {
  const n = normalizeInterval(intervalMin);
  return {
    title: `What did you do in the last ${n} min?`,
    message: 'Pick an answer to see the real numbers.',
  };
}

export function revealWithGuess(notice: CheckinNotice, guess: FocusGuess): CheckinNotice {
  const said = guess === 'work' ? 'You said: mostly work.' : 'You said: got distracted.';
  return { ...notice, message: `${said}\n${notice.message}` };
}
