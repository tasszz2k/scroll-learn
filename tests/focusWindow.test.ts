import { describe, expect, it } from 'vitest';
import type { FocusDay } from '../src/common/focus/aggregate';
import { applyDeltas, localDateKey } from '../src/common/focus/aggregate';
import type { FocusTitleDay } from '../src/common/focus/titles';
import { applyTitleDeltas } from '../src/common/focus/titles';
import type { MinuteDelta, UsageBucket } from '../src/common/focus/tracking';
import { MINUTE_MS, emptyBucket } from '../src/common/focus/tracking';
import { buildWindowDetail, latestWindow, parseWindowHash, shiftWindow } from '../src/common/focus/window';

const start = new Date(2026, 11, 10, 23, 35).getTime();
const end = start + 5 * MINUTE_MS;
const m0 = start / MINUTE_MS;

function delta(minute: number, domain: string, ms: number, cat: 'distracting' | 'work' | 'neutral', title?: string): MinuteDelta {
  const bucket: UsageBucket = emptyBucket();
  bucket.active = ms;
  bucket[cat] = ms;
  bucket.d[domain] = { f: ms, a: 0 };
  return { minute, bucket, titles: title ? { [domain]: { [title]: { f: ms, a: 0 } } } : undefined };
}

function build(deltas: MinuteDelta[]): { days: Record<string, FocusDay>; titleDays: Record<string, FocusTitleDay> } {
  return { days: applyDeltas({}, deltas), titleDays: applyTitleDeltas({}, deltas) };
}

describe('parseWindowHash', () => {
  it('reads the start and end of the window', () => {
    expect(parseWindowHash(`#stats:focus:${start}-${end}`)).toEqual({ start, end });
  });

  it('rejects other hashes, reversed windows and windows over an hour', () => {
    expect(parseWindowHash('#stats:focus')).toBeNull();
    expect(parseWindowHash(`#stats:focus:${end}-${start}`)).toBeNull();
    expect(parseWindowHash(`#stats:focus:${start}-${start + 61 * MINUTE_MS}`)).toBeNull();
  });
});

describe('latestWindow and shiftWindow', () => {
  it('picks the last window that has ended', () => {
    const now = new Date(2026, 11, 10, 23, 42, 30).getTime();
    expect(latestWindow(now, 5)).toEqual({ start, end });
  });

  it('steps by the window length', () => {
    expect(shiftWindow({ start, end }, -1)).toEqual({ start: start - 5 * MINUTE_MS, end: start });
    const hour = { start: end - 60 * MINUTE_MS, end };
    expect(shiftWindow(hour, 1)).toEqual({ start: end, end: end + 60 * MINUTE_MS });
  });
});

describe('buildWindowDetail', () => {
  it('keeps only the minutes inside the window, one entry per minute', () => {
    const { days, titleDays } = build([
      delta(m0 - 1, 'before.com', 60_000, 'work'),
      delta(m0, 'facebook.com', 60_000, 'distracting', 'Feed'),
      delta(m0 + 2, 'docs.google.com', 30_000, 'work', 'Plan'),
      delta(m0 + 5, 'after.com', 60_000, 'work'),
    ]);
    const detail = buildWindowDetail(days, titleDays, start, end);
    expect(detail.available).toBe(true);
    expect(detail.minutes.map(m => m.top)).toEqual(['facebook.com', null, 'docs.google.com', null, null]);
    expect(detail.total.active).toBe(90_000);
    // docs.google.com has 30s, under the 1 minute list limit; its time stays in the totals.
    expect(detail.top.map(t => t.domain)).toEqual(['facebook.com']);
    expect(detail.titles['facebook.com']).toEqual([{ title: 'Feed', ms: 60_000, focusedMs: 60_000, audibleMs: 0 }]);
    expect(detail.titles['docs.google.com']).toBeUndefined();
  });

  it('reads both days when the window crosses midnight', () => {
    const s = new Date(2026, 11, 10, 23, 58).getTime();
    const e = s + 5 * MINUTE_MS;
    const first = s / MINUTE_MS;
    const { days, titleDays } = build([
      delta(first, 'a.com', 60_000, 'work'),
      delta(first + 3, 'b.com', 60_000, 'neutral'),
    ]);
    expect(Object.keys(days)).toEqual([localDateKey(s), localDateKey(e)]);
    const detail = buildWindowDetail(days, titleDays, s, e);
    expect(detail.minutes.map(m => m.top)).toEqual(['a.com', null, null, 'b.com', null]);
  });

  it('reports unavailable once the minute detail was rolled up', () => {
    const date = localDateKey(start);
    const day: FocusDay = { date, total: emptyBucket(), hours: {} };
    const detail = buildWindowDetail({ [date]: day }, {}, start, end);
    expect(detail.available).toBe(false);
    expect(detail.minutes).toHaveLength(5);
  });
});
