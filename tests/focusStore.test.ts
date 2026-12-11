import { beforeEach, describe, expect, it } from 'vitest';
import {
  addFocusDeltas,
  applyTitleRuleToStored,
  deleteAllFocusData,
  exportFocusData,
  focusDayKey,
  focusTitleDayKey,
  getFocusDay,
  getFocusIndex,
  getTitleDays,
  getTitleIndex,
  planPrune,
  pruneFocusData,
  saveTrackerState,
  updateCheckinState,
} from '../src/common/focus/store';
import type { MinuteDelta } from '../src/common/focus/tracking';
import { MINUTE_MS, emptyBucket } from '../src/common/focus/tracking';
import { STORAGE_KEYS } from '../src/common/types';

function installChromeMock() {
  const store: Record<string, unknown> = {};
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          const out: Record<string, unknown> = {};
          for (const k of keys) {
            if (k in store) out[k] = structuredClone(store[k]);
          }
          return out;
        },
        set: async (entries: Record<string, unknown>) => {
          Object.assign(store, structuredClone(entries));
        },
        remove: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          for (const k of keys) delete store[k];
        },
      },
    },
  };
  return store;
}

function delta(at: number, domain: string, ms: number): MinuteDelta {
  const bucket = emptyBucket();
  bucket.active = ms;
  bucket.distracting = ms;
  bucket.d[domain] = { f: ms, a: 0 };
  return { minute: Math.floor(at / MINUTE_MS), bucket };
}

const DEC10 = new Date(2026, 11, 10, 10, 0).getTime();

describe('focus store', () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    store = installChromeMock();
  });

  it('keeps every write when many run at once', async () => {
    await Promise.all(
      Array.from({ length: 20 }, () => addFocusDeltas([delta(DEC10, 'youtube.com', 1000)], 90, DEC10)),
    );
    const day = await getFocusDay('2026-12-10');
    expect(day?.total.active).toBe(20_000);
    expect(day?.hours['10'].d['youtube.com'].f).toBe(20_000);
    expect((await getFocusIndex())['2026-12-10']).toEqual({ minutes: true });
  });

  it('plans retention and minute rollups', () => {
    const index = {
      '2026-09-01': { minutes: false },
      '2026-12-07': { minutes: true },
      '2026-12-09': { minutes: true },
      '2026-12-10': { minutes: true },
    };
    expect(planPrune(index, '2026-12-10', 90)).toEqual({ remove: ['2026-09-01'], strip: ['2026-12-07'] });
    // Retention is clamped to the 7 day minimum.
    expect(planPrune(index, '2026-12-10', 3).remove).not.toContain('2026-12-07');
    expect(planPrune({ '2026-12-03': { minutes: false } }, '2026-12-10', 3).remove).toEqual(['2026-12-03']);
  });

  it('drops minute data from old days but keeps the hourly rollup', async () => {
    const old = new Date(2026, 11, 5, 9, 0).getTime();
    await addFocusDeltas([delta(old, 'x.com', 30_000)], 90, old);
    await pruneFocusData(90, DEC10);
    const day = await getFocusDay('2026-12-05');
    expect(day?.minutes).toBeUndefined();
    expect(day?.hours['9'].active).toBe(30_000);
    expect((await getFocusIndex())['2026-12-05']).toEqual({ minutes: false });
  });

  it('removes days past retention when a new day starts', async () => {
    const old = new Date(2026, 7, 1, 9, 0).getTime();
    await addFocusDeltas([delta(old, 'x.com', 30_000)], 90, old);
    await addFocusDeltas([delta(DEC10, 'x.com', 30_000)], 90, DEC10);
    expect(store[focusDayKey('2026-08-01')]).toBeUndefined();
    expect(Object.keys(await getFocusIndex())).toEqual(['2026-12-10']);
  });

  it('AC-11: delete all leaves no focus keys', async () => {
    await addFocusDeltas([delta(DEC10, 'x.com', 30_000)], 90, DEC10);
    await saveTrackerState({ targets: [], since: DEC10, lastHeartbeatAt: DEC10 });
    await updateCheckinState(s => ({ ...s, warningStreak: 2 }));
    store.other_key = 1;
    await deleteAllFocusData();
    expect(Object.keys(store)).toEqual(['other_key']);
  });

  it('exports CSV and JSON', async () => {
    await addFocusDeltas(
      [{ ...delta(DEC10, 'youtube.com', 30_000), titles: { 'youtube.com': { 'Video A, part 1': { f: 30_000, a: 0 } } } }],
      90,
      DEC10,
    );
    const csv = await exportFocusData('csv');
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('date,hour,record,name,focused_ms,audible_ms,total_ms,domain');
    expect(lines).toContain('2026-12-10,10,active,,,,30000,');
    expect(lines).toContain('2026-12-10,10,category,distracting,,,30000,');
    expect(lines).toContain('2026-12-10,10,domain,youtube.com,30000,0,30000,youtube.com');
    expect(lines).toContain('2026-12-10,,title,"Video A, part 1",30000,0,30000,youtube.com');
    const json = JSON.parse(await exportFocusData('json'));
    expect(json.days).toHaveLength(1);
    expect(json.titles[0].total['youtube.com']['Video A, part 1'].f).toBe(30_000);
    expect(json.titles[0].minutes).toBeUndefined();
    expect(store[STORAGE_KEYS.FOCUS_DAYS]).toBeDefined();
  });
});

function titledDelta(at: number, domain: string, title: string, ms: number): MinuteDelta {
  return { ...delta(at, domain, ms), titles: { [domain]: { [title]: { f: ms, a: 0 } } } };
}

describe('focus title store', () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    store = installChromeMock();
  });

  it('stores title time per day next to the domain day', async () => {
    await addFocusDeltas([titledDelta(DEC10, 'youtube.com', 'Video A', 20_000)], 90, DEC10);
    await addFocusDeltas([titledDelta(DEC10 + 30_000, 'youtube.com', 'Video B', 10_000)], 90, DEC10);
    const day = (await getTitleDays(['2026-12-10']))['2026-12-10'];
    expect(day?.total['youtube.com']).toEqual({ 'Video A': { f: 20_000, a: 0 }, 'Video B': { f: 10_000, a: 0 } });
    expect((await getTitleIndex())['2026-12-10']).toEqual({ minutes: true });
  });

  it('PT-7: keeps titles for a shorter time than domain totals', async () => {
    const old = new Date(2026, 10, 1, 9, 0).getTime();
    await addFocusDeltas([titledDelta(old, 'x.com', 'Old post', 30_000)], 90, old, 30);
    await addFocusDeltas([titledDelta(DEC10, 'x.com', 'New post', 30_000)], 90, DEC10, 30);
    expect(store[focusTitleDayKey('2026-11-01')]).toBeUndefined();
    expect(store[focusDayKey('2026-11-01')]).toBeDefined();
    expect(Object.keys(await getTitleIndex())).toEqual(['2026-12-10']);
  });

  it('PT-12: applies a new rule to stored titles', async () => {
    await addFocusDeltas(
      [
        titledDelta(DEC10, 'bank.example.com', 'Account 1', 10_000),
        titledDelta(DEC10 + MINUTE_MS, 'notes.com', 'Project Falcon plan', 10_000),
      ],
      90,
      DEC10,
    );
    expect(await applyTitleRuleToStored({ id: 'r1', kind: 'domain', pattern: 'example.com', enabled: true })).toBe(1);
    await applyTitleRuleToStored({ id: 'r2', kind: 'title', pattern: 'falcon', enabled: true });
    const day = (await getTitleDays(['2026-12-10']))['2026-12-10'];
    expect(day?.total['bank.example.com']).toEqual({ '[hidden]': { f: 10_000, a: 0 } });
    expect(Object.keys(day?.total['notes.com'] ?? {})).toEqual(['Project [redacted] plan']);
    expect(Object.keys(Object.values(day?.minutes ?? {})[0])).toEqual(['bank.example.com']);
  });

  it('delete all also removes titles', async () => {
    await addFocusDeltas([titledDelta(DEC10, 'x.com', 'Post', 30_000)], 90, DEC10);
    await deleteAllFocusData();
    expect(Object.keys(store)).toEqual([]);
  });
});
