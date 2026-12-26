import { describe, expect, it } from 'vitest';
import { PHONEMES, PHONEME_BY_SYMBOL } from '../src/dashboard/components/shadow/ipa/phonemes';
import { bumpDailyCount, symbolDailySeries } from '../src/dashboard/components/shadow/ipa/ipaStats';
import { samePoints, segmentPath } from '../src/dashboard/components/shadow/ipa/pathGeometry';
import { nodeKey, PATH, PATH_SECTIONS } from '../src/dashboard/components/shadow/ipa/pathOrder';
import { currentNodeKey, nodeLevel, nodeState, soundSummary } from '../src/dashboard/components/shadow/ipa/pathSummary';
import type { IpaProgress } from '../src/common/types';

describe('path order', () => {
  it('lists every sound exactly once', () => {
    const symbols = PATH.filter((n) => n.kind === 'sound').map((n) => (n.kind === 'sound' ? n.symbol : ''));
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(symbols.sort()).toEqual(PHONEMES.map((p) => p.symbol).sort());
  });

  it('pair nodes reference real sounds and come after both', () => {
    PATH.forEach((n, i) => {
      if (n.kind !== 'pair') return;
      expect(PHONEME_BY_SYMBOL[n.a], n.a).toBeDefined();
      expect(PHONEME_BY_SYMBOL[n.b], n.b).toBeDefined();
      const idxA = PATH.findIndex((x) => x.kind === 'sound' && x.symbol === n.a);
      const idxB = PATH.findIndex((x) => x.kind === 'sound' && x.symbol === n.b);
      expect(idxA).toBeLessThan(i);
      expect(idxB).toBeLessThan(i);
    });
  });

  it('has unique keys and known sections', () => {
    const keys = PATH.map(nodeKey);
    expect(new Set(keys).size).toBe(keys.length);
    const ids = new Set(PATH_SECTIONS.map((s) => s.id));
    for (const n of PATH) expect(ids.has(n.section)).toBe(true);
  });
});

describe('soundSummary', () => {
  it('is empty for a new sound', () => {
    expect(soundSummary(undefined)).toEqual({ state: 'new', stars: 0, listenPoints: 0, speakPoints: 0, progressPct: 0, accuracyPct: null });
  });

  it('does not give stars for one lucky answer', () => {
    const s = soundSummary({ correct: 1, total: 1, lastSeen: 1 });
    expect(s.stars).toBe(0);
    expect(s.state).toBe('practicing');
  });

  it('caps listening-only at 2 stars and gives 5 for full marks on both', () => {
    expect(soundSummary({ correct: 10, total: 10, lastSeen: 1 }).stars).toBe(2);
    const full = soundSummary({ correct: 10, total: 10, productionCorrect: 5, productionTotal: 5, lastSeen: 1 });
    expect(full.stars).toBe(5);
    expect(full.state).toBe('mastered');
    expect(full.progressPct).toBe(100);
    expect(full.accuracyPct).toBe(100);
  });

  it('combines accuracy across listening and speaking', () => {
    const s = soundSummary({ correct: 8, total: 10, productionCorrect: 2, productionTotal: 5, lastSeen: 1 });
    expect(s.accuracyPct).toBe(Math.round((10 / 15) * 100));
  });
});

describe('path state', () => {
  const mastered = { correct: 10, total: 10, lastSeen: 1 };
  it('marks the first unmastered node as current', () => {
    const progress: IpaProgress = { 'iː': mastered };
    expect(currentNodeKey(PATH, progress)).toBe('ɪ');
    expect(currentNodeKey(PATH, {})).toBe('iː');
  });
  it('a pair is mastered only when both sounds are', () => {
    const pair = PATH.find((n) => n.kind === 'pair')!;
    expect(nodeState(pair, { 'iː': mastered })).toBe('practicing');
    expect(nodeState(pair, { 'iː': mastered, 'ɪ': mastered })).toBe('mastered');
    expect(nodeState(pair, {})).toBe('new');
  });
  it('returns null when everything is mastered', () => {
    const all: IpaProgress = {};
    for (const p of PHONEMES) all[p.symbol] = mastered;
    expect(currentNodeKey(PATH, all)).toBeNull();
  });
});

describe('daily counts', () => {
  it('adds per day and symbol without mutating', () => {
    const base = { practiceDates: ['2026-12-20'] };
    const a = bumpDailyCount(base, '2026-12-21', 'iː');
    const b = bumpDailyCount(a, '2026-12-21', 'iː');
    expect(base).toEqual({ practiceDates: ['2026-12-20'] });
    expect(b.dailyCounts?.['2026-12-21']?.['iː']).toBe(2);
    expect(b.practiceDates).toEqual(['2026-12-20']);
  });
  it('keeps at most N days', () => {
    let stats = { practiceDates: [] as string[] };
    for (let d = 1; d <= 5; d++) stats = bumpDailyCount(stats, `2026-12-0${d}`, 'p', 3);
    expect(Object.keys(stats.dailyCounts ?? {})).toEqual(['2026-12-03', '2026-12-04', '2026-12-05']);
  });
  it('builds a 7 day series with gaps as zero', () => {
    const stats = bumpDailyCount({ practiceDates: [] }, '2026-12-21', 'iː');
    const series = symbolDailySeries(stats, 'iː', new Date(2026, 11, 21), 7);
    expect(series).toHaveLength(7);
    expect(series[6]).toEqual({ date: '2026-12-21', count: 1 });
    expect(series[0]).toEqual({ date: '2026-12-15', count: 0 });
    expect(symbolDailySeries(undefined, 'iː', new Date(2026, 11, 21), 2).map((d) => d.count)).toEqual([0, 0]);
  });
});

describe('path geometry', () => {
  it('draws a vertical S-curve between two node centres', () => {
    expect(segmentPath({ x: 10, y: 0 }, { x: 50, y: 100 })).toBe('M 10 0 C 10 50, 50 50, 50 100');
  });
  it('rounds to one decimal', () => {
    expect(segmentPath({ x: 1.234, y: 0 }, { x: 2, y: 3.456 })).toBe('M 1.2 0 C 1.2 1.7, 2 1.7, 2 3.5');
  });
  it('treats sub-pixel moves as equal so measuring does not loop', () => {
    expect(samePoints([{ x: 1, y: 1 }], [{ x: 1.3, y: 0.8 }])).toBe(true);
    expect(samePoints([{ x: 1, y: 1 }], [{ x: 2, y: 1 }])).toBe(false);
    expect(samePoints([], [{ x: 0, y: 0 }])).toBe(false);
  });
});

describe('nodeLevel', () => {
  const sound = { kind: 'sound', symbol: 'iː', section: 'vowels' } as Parameters<typeof nodeLevel>[0];
  const pair = { kind: 'pair', a: 'iː', b: 'ɪ', section: 'vowels' } as Parameters<typeof nodeLevel>[0];
  const entry = (correct: number, productionCorrect = 0, productionTotal = 0) =>
    ({ symbol: 'iː', total: 10, correct, productionTotal, productionCorrect, firstSeen: 1 }) as never;

  it('steps up with stars', () => {
    expect(nodeLevel(sound, {})).toBe(0);
    expect(nodeLevel(sound, { 'iː': entry(2) })).toBe(1);
    expect(nodeLevel(sound, { 'iː': entry(10) })).toBe(2);
    expect(nodeLevel(sound, { 'iː': entry(10, 4, 5) })).toBe(3);
    expect(nodeLevel(sound, { 'iː': entry(10, 5, 5) })).toBe(4);
  });

  it('takes the weaker sound of a pair', () => {
    expect(nodeLevel(pair, {})).toBe(0);
    expect(nodeLevel(pair, { 'iː': entry(10, 5, 5) })).toBe(1);
    expect(nodeLevel(pair, { 'iː': entry(10, 5, 5), 'ɪ': entry(10) })).toBe(2);
  });
});
