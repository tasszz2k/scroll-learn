import { describe, expect, it } from 'vitest';
import type { CheckinSettings } from '../src/common/focus/checkin';
import {
  EMPTY_CHECKIN,
  buildCheckin,
  buildHourly,
  formatMinutes,
  isSuppressed,
  nextBoundary,
  revealWithGuess,
  windowStart,
} from '../src/common/focus/checkin';
import type { UsageBucket } from '../src/common/focus/tracking';
import { MINUTE_MS, emptyBucket } from '../src/common/focus/tracking';

const settings: CheckinSettings = {
  focusIntervalMin: 15,
  focusThresholdMin: 5,
  focusEscalation: true,
  focusQuietHours: [],
};

function bucket(parts: Record<string, { min: number; cat: 'distracting' | 'work' | 'neutral' }>): UsageBucket {
  const b = emptyBucket();
  for (const [domain, { min, cat }] of Object.entries(parts)) {
    b.d[domain] = { f: min * MINUTE_MS, a: 0 };
    b[cat] += min * MINUTE_MS;
    b.active += min * MINUTE_MS;
  }
  return b;
}

describe('window alignment (FR-11)', () => {
  it('aligns to the clock for every allowed N', () => {
    const now = new Date(2026, 11, 10, 10, 37, 12).getTime();
    const cases: Array<[number, number]> = [[5, 35], [10, 30], [15, 30], [20, 20], [30, 30], [60, 0]];
    for (const [n, minute] of cases) {
      expect(new Date(windowStart(now, n)).getMinutes()).toBe(minute);
      expect(nextBoundary(now, n) - windowStart(now, n)).toBe(n * MINUTE_MS);
    }
  });

  it('falls back to 15 for a value that does not divide the hour', () => {
    const now = new Date(2026, 11, 10, 10, 37).getTime();
    expect(new Date(windowStart(now, 7)).getMinutes()).toBe(30);
  });
});

describe('buildCheckin', () => {
  it('skips windows with less than 1 minute active (FR-13)', () => {
    const b = emptyBucket();
    b.active = 50_000;
    expect(buildCheckin(b, settings, 0, false).kind).toBe('skip');
  });

  it('AC-6: 4 minutes is a normal summary, 6 minutes is a warning', () => {
    const four = buildCheckin(bucket({ 'youtube.com': { min: 4, cat: 'distracting' }, 'github.com': { min: 10, cat: 'work' } }), settings, 0, false);
    expect(four.kind).toBe('normal');
    const six = buildCheckin(bucket({ 'youtube.com': { min: 6, cat: 'distracting' } }), settings, 0, false);
    expect(six.kind).toBe('warning');
    expect(six.warningStreak).toBe(1);
  });

  it('shows a positive note when nothing was distracting', () => {
    const n = buildCheckin(bucket({ 'github.com': { min: 12, cat: 'work' } }), settings, 0, false);
    expect(n.kind).toBe('positive');
    expect(n.title).toBe('Good 15 minutes, 0 min distracted');
  });

  it('AC-7: the second warning in a row stays until clicked', () => {
    const b = bucket({ 'youtube.com': { min: 8, cat: 'distracting' } });
    const n = buildCheckin(b, settings, 1, false);
    expect(n.kind).toBe('escalated');
    expect(n.requireInteraction).toBe(true);
    const off = buildCheckin(b, { ...settings, focusEscalation: false }, 1, false);
    expect(off.kind).toBe('warning');
    expect(off.requireInteraction).toBe(false);
  });

  it('threshold 0 makes every window a warning', () => {
    const n = buildCheckin(bucket({ 'github.com': { min: 12, cat: 'work' } }), { ...settings, focusThresholdMin: 0 }, 0, false);
    expect(n.kind).toBe('warning');
  });

  it('builds the message from the top 3 domains', () => {
    const n = buildCheckin(
      bucket({ 'youtube.com': { min: 11, cat: 'distracting' }, 'facebook.com': { min: 3, cat: 'distracting' } }),
      settings,
      0,
      false,
    );
    expect(n.title).toBe('Distracted 14 of 15 min');
    expect(n.message).toBe('youtube.com 11m\nfacebook.com 3m');
  });

  it('puts the distracted minutes in the title of a normal check-in', () => {
    const n = buildCheckin(bucket({ 'youtube.com': { min: 3, cat: 'distracting' }, 'github.com': { min: 2, cat: 'work' } }), { ...settings, focusIntervalMin: 5 }, 0, false);
    expect(n.kind).toBe('normal');
    expect(n.title).toBe('Last 5 min: 3 of 5 min distracted');
    expect(n.message).toBe('youtube.com 3m\ngithub.com 2m');
  });

  it('keeps the minutes in the escalated title', () => {
    const n = buildCheckin(bucket({ 'youtube.com': { min: 8, cat: 'distracting' } }), settings, 1, false);
    expect(n.title).toBe('Still distracted: 8 of 15 min (2 in a row)');
  });

  it('suppressed windows skip and reset the streak', () => {
    const n = buildCheckin(bucket({ 'youtube.com': { min: 10, cat: 'distracting' } }), settings, 3, true);
    expect(n.kind).toBe('skip');
    expect(n.warningStreak).toBe(0);
  });

  it('adds the guess when ask-first is on', () => {
    const n = buildCheckin(bucket({ 'youtube.com': { min: 10, cat: 'distracting' } }), settings, 0, false);
    expect(revealWithGuess(n, 'work').message).toBe('You said: mostly work.\nyoutube.com 10m');
  });
});

describe('suppression', () => {
  const noon = new Date(2026, 11, 10, 12, 0).getTime();

  it('respects snooze', () => {
    expect(isSuppressed(noon, { ...EMPTY_CHECKIN, snoozeUntil: noon + 1 }, [])).toBe(true);
    expect(isSuppressed(noon, { ...EMPTY_CHECKIN, snoozeUntil: noon }, [])).toBe(false);
  });

  it('respects quiet hours', () => {
    expect(isSuppressed(noon, EMPTY_CHECKIN, [{ from: '11:30', to: '13:00' }])).toBe(true);
    expect(isSuppressed(noon, EMPTY_CHECKIN, [{ from: '13:00', to: '14:00' }])).toBe(false);
  });
});

describe('formatting', () => {
  it('formats minutes and hours', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(20_000)).toBe('<1m');
    expect(formatMinutes(14 * MINUTE_MS)).toBe('14m');
    expect(formatMinutes(90 * MINUTE_MS)).toBe('1h 30m');
  });

  it('builds the hourly summary even with zero distraction (FR-21)', () => {
    const h = buildHourly(bucket({ 'github.com': { min: 40, cat: 'work' } }));
    expect(h?.title).toBe('Last hour: 40m active');
    expect(h?.message).toBe('Distracting 0m, Work 40m, Neutral 0m\ngithub.com 40m');
  });

  it('skips the hourly summary when the hour has less than 1 minute active', () => {
    expect(buildHourly(emptyBucket())).toBeNull();
    const b = emptyBucket();
    b.active = 50_000;
    expect(buildHourly(b)).toBeNull();
  });
});
