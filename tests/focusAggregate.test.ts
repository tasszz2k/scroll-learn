import { describe, expect, it } from 'vitest';
import type { FocusDay } from '../src/common/focus/aggregate';
import {
  addDays,
  applyDeltas,
  buildReport,
  localDateKey,
  longestDistractingSession,
  periodDates,
  previousAnchor,
  sumRange,
  summarizeDay,
  topDomains,
} from '../src/common/focus/aggregate';
import type { MinuteDelta, UsageBucket } from '../src/common/focus/tracking';
import { MINUTE_MS, emptyBucket } from '../src/common/focus/tracking';

function minuteAt(y: number, mo: number, d: number, h: number, m: number): number {
  return Math.floor(new Date(y, mo, d, h, m).getTime() / MINUTE_MS);
}

function delta(minute: number, domain: string, ms: number, cat: 'distracting' | 'work' | 'neutral'): MinuteDelta {
  const bucket: UsageBucket = emptyBucket();
  bucket.active = ms;
  bucket[cat] = ms;
  bucket.d[domain] = { f: ms, a: 0 };
  return { minute, bucket };
}

describe('date helpers', () => {
  it('builds week and month periods', () => {
    // 2026-12-10 is a Thursday, so the week is Monday 7 to Sunday 13.
    expect(periodDates('week', '2026-12-10')).toEqual([
      '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13',
    ]);
    expect(periodDates('month', '2026-02-15')).toHaveLength(28);
    expect(previousAnchor('month', '2026-01-20')).toBe('2025-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('applyDeltas', () => {
  it('fills minutes, hours and the day total, split at midnight', () => {
    const before = minuteAt(2026, 11, 10, 23, 59);
    const after = minuteAt(2026, 11, 11, 0, 0);
    const days = applyDeltas({}, [delta(before, 'youtube.com', 40_000, 'distracting'), delta(after, 'github.com', 60_000, 'work')]);
    expect(Object.keys(days).sort()).toEqual(['2026-12-10', '2026-12-11']);
    expect(days['2026-12-10'].hours['23'].distracting).toBe(40_000);
    expect(days['2026-12-11'].total.work).toBe(60_000);
    expect(days['2026-12-11'].minutes?.[String(after)].active).toBe(60_000);
  });

  it('adds to existing data without mutating it', () => {
    const m = minuteAt(2026, 11, 10, 10, 0);
    const first = applyDeltas({}, [delta(m, 'x.com', 10_000, 'distracting')]);
    const snapshot = JSON.stringify(first);
    const second = applyDeltas(first, [delta(m, 'x.com', 5_000, 'distracting')]);
    expect(second['2026-12-10'].total.active).toBe(15_000);
    expect(JSON.stringify(first)).toBe(snapshot);
  });
});

describe('summaries', () => {
  it('sums a check-in window from minute buckets', () => {
    const start = new Date(2026, 11, 10, 10, 0).getTime();
    const deltas = Array.from({ length: 20 }, (_, i) => delta(Math.floor(start / MINUTE_MS) + i, 'youtube.com', MINUTE_MS, 'distracting'));
    const days = applyDeltas({}, deltas);
    const w = sumRange(Object.values(days), start, start + 15 * MINUTE_MS);
    expect(w.distracting).toBe(15 * MINUTE_MS);
  });

  it('finds the longest Distracting session, allowing a 1 minute gap', () => {
    const base = minuteAt(2026, 11, 10, 9, 0);
    const minutes: Record<string, UsageBucket> = {};
    for (const i of [0, 1, 2, 4, 5, 10, 11]) {
      const b = emptyBucket();
      b.distracting = MINUTE_MS;
      minutes[String(base + i)] = b;
    }
    expect(longestDistractingSession(minutes)).toBe(5 * MINUTE_MS);
  });

  it('ranks top domains by focused plus audible time', () => {
    const b = emptyBucket();
    b.d = { 'a.com': { f: 1, a: 5 }, 'b.com': { f: 10, a: 0 }, 'c.com': { f: 0, a: 0 } };
    expect(topDomains(b, 5).map(t => t.domain)).toEqual(['b.com', 'a.com']);
  });

  it('summarizes an empty day as zero', () => {
    const s = summarizeDay(undefined, '2026-12-10');
    expect(s.total.active).toBe(0);
    expect(s.top).toEqual([]);
    expect(s.longestDistractingMs).toBe(0);
  });
});

describe('buildReport', () => {
  function dayWith(date: string, distractingMin: number): FocusDay {
    const [y, m, d] = date.split('-').map(Number);
    const minute = minuteAt(y, m - 1, d, 14, 0);
    return applyDeltas({}, [delta(minute, 'youtube.com', distractingMin * MINUTE_MS, 'distracting')])[date];
  }

  it('day view has 24 hourly bars and compares with yesterday', () => {
    const days = { '2026-12-10': dayWith('2026-12-10', 30), '2026-12-09': dayWith('2026-12-09', 10) };
    const r = buildReport('day', '2026-12-10', days);
    expect(r.bars).toHaveLength(24);
    expect(r.bars[14].distracting).toBe(30 * MINUTE_MS);
    expect(r.previous.distracting).toBe(10 * MINUTE_MS);
  });

  it('AC-14: week view has a bar per day and the previous week', () => {
    const days: Record<string, FocusDay> = {};
    for (let i = 0; i < 14; i++) {
      const key = addDays('2026-11-30', i);
      days[key] = dayWith(key, i + 1);
    }
    const r = buildReport('week', '2026-12-10', days);
    expect(r.bars.map(b => b.key)[0]).toBe('2026-12-07');
    expect(r.bars).toHaveLength(7);
    expect(r.total.distracting).toBe((8 + 9 + 10 + 11 + 12 + 13 + 14) * MINUTE_MS);
    expect(r.previous.distracting).toBe((1 + 2 + 3 + 4 + 5 + 6 + 7) * MINUTE_MS);
    const month = buildReport('month', '2026-12-10', days);
    expect(month.bars).toHaveLength(31);
  });

  it('uses local date keys', () => {
    expect(localDateKey(new Date(2026, 0, 5, 23, 59).getTime())).toBe('2026-01-05');
  });
});
