// chrome.storage.local layer for focus check-in. The background service
// worker is the only writer; every write goes through one promise queue so
// two events never read-modify-write the same day at once.

import { STORAGE_KEYS } from '../types';
import type { FocusDay } from './aggregate';
import { addDays, applyDeltas, localDateKey } from './aggregate';
import type { CheckinState } from './checkin';
import { EMPTY_CHECKIN } from './checkin';
import type { FocusTitleRule } from '../types';
import type { FocusTitleDay } from './titles';
import { applyRuleToTitleDay, applyTitleDeltas, clampTitleRetention } from './titles';
import type { MinuteDelta, TrackerState } from './tracking';
import { EMPTY_TRACKER } from './tracking';

// Which days are stored and whether they still carry minute data, so prune,
// export and delete never read all of chrome.storage.local.
export type FocusDaysIndex = Record<string, { minutes: boolean }>;

// Minute data feeds the check-in windows (which can cross midnight) and the
// longest session in the popup. Older days keep only hourly rollups, which
// keeps a full year well under the 10 MB storage.local quota.
const MINUTE_DATA_DAYS = 2;

export function focusDayKey(date: string): string {
  return `${STORAGE_KEYS.FOCUS_DAY_PREFIX}${date}`;
}

export function focusTitleDayKey(date: string): string {
  return `${STORAGE_KEYS.FOCUS_TITLE_PREFIX}${date}`;
}

const DEFAULT_TITLE_RETENTION_DAYS = 30;

async function getOne<T>(key: string, fallback: T): Promise<T> {
  try {
    const result = await chrome.storage.local.get(key);
    return result[key] !== undefined ? (result[key] as T) : fallback;
  } catch {
    return fallback;
  }
}

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn);
  queue = run.catch(() => undefined);
  return run;
}

export async function getFocusIndex(): Promise<FocusDaysIndex> {
  return getOne<FocusDaysIndex>(STORAGE_KEYS.FOCUS_DAYS, {});
}

export async function getFocusDays(dates: string[]): Promise<Record<string, FocusDay | undefined>> {
  if (dates.length === 0) return {};
  const keys = dates.map(focusDayKey);
  let result: Record<string, unknown> = {};
  try {
    result = await chrome.storage.local.get(keys);
  } catch {
    // Leave empty: callers treat a missing day as zero.
  }
  const out: Record<string, FocusDay | undefined> = {};
  dates.forEach((date, i) => {
    out[date] = result[keys[i]] as FocusDay | undefined;
  });
  return out;
}

export async function getFocusDay(date: string): Promise<FocusDay | undefined> {
  return (await getFocusDays([date]))[date];
}

export async function getTitleIndex(): Promise<FocusDaysIndex> {
  return getOne<FocusDaysIndex>(STORAGE_KEYS.FOCUS_TITLE_DAYS, {});
}

export async function getTitleDays(dates: string[]): Promise<Record<string, FocusTitleDay | undefined>> {
  if (dates.length === 0) return {};
  const keys = dates.map(focusTitleDayKey);
  let result: Record<string, unknown> = {};
  try {
    result = await chrome.storage.local.get(keys);
  } catch {
    // Leave empty: a missing day has no titles.
  }
  const out: Record<string, FocusTitleDay | undefined> = {};
  dates.forEach((date, i) => {
    out[date] = result[keys[i]] as FocusTitleDay | undefined;
  });
  return out;
}

export async function getTrackerState(): Promise<TrackerState> {
  return { ...EMPTY_TRACKER, ...(await getOne<Partial<TrackerState>>(STORAGE_KEYS.FOCUS_TRACKER, {})) };
}

export async function saveTrackerState(state: TrackerState): Promise<void> {
  await enqueue(() => chrome.storage.local.set({ [STORAGE_KEYS.FOCUS_TRACKER]: state }));
}

export async function getCheckinState(): Promise<CheckinState> {
  return { ...EMPTY_CHECKIN, ...(await getOne<Partial<CheckinState>>(STORAGE_KEYS.FOCUS_CHECKIN, {})) };
}

export function updateCheckinState(fn: (s: CheckinState) => CheckinState): Promise<CheckinState> {
  return enqueue(async () => {
    const next = fn(await getCheckinState());
    await chrome.storage.local.set({ [STORAGE_KEYS.FOCUS_CHECKIN]: next });
    return next;
  });
}

// Pure: which stored days to drop and which to strip of minute data.
export function planPrune(
  index: FocusDaysIndex,
  today: string,
  retentionDays: number,
): { remove: string[]; strip: string[] } {
  const keepDays = Math.max(7, Math.min(365, Math.round(retentionDays) || 90));
  const oldest = addDays(today, -(keepDays - 1));
  const minutesFrom = addDays(today, -(MINUTE_DATA_DAYS - 1));
  const remove: string[] = [];
  const strip: string[] = [];
  for (const [date, meta] of Object.entries(index)) {
    if (date < oldest) remove.push(date);
    else if (meta.minutes && date < minutesFrom) strip.push(date);
  }
  return { remove: remove.sort(), strip: strip.sort() };
}

// Domain days and title days share the same plan; only the key, the index
// and the retention differ.
async function pruneSet(
  today: string,
  keepDays: number,
  indexKey: string,
  dayKey: (date: string) => string,
): Promise<void> {
  const index = await getOne<FocusDaysIndex>(indexKey, {});
  const { remove, strip } = planPrune(index, today, keepDays);
  if (remove.length === 0 && strip.length === 0) return;
  const nextIndex: FocusDaysIndex = { ...index };
  for (const date of remove) delete nextIndex[date];
  const writes: Record<string, unknown> = {};
  let stored: Record<string, unknown> = {};
  if (strip.length > 0) {
    try {
      stored = await chrome.storage.local.get(strip.map(dayKey));
    } catch {
      stored = {};
    }
  }
  for (const date of strip) {
    const day = stored[dayKey(date)] as { minutes?: unknown } | undefined;
    nextIndex[date] = { minutes: false };
    if (!day) continue;
    const { minutes: _minutes, ...rest } = day;
    writes[dayKey(date)] = rest;
  }
  writes[indexKey] = nextIndex;
  if (remove.length > 0) await chrome.storage.local.remove(remove.map(dayKey));
  await chrome.storage.local.set(writes);
}

async function pruneLocked(today: string, retentionDays: number, titleRetentionDays: number): Promise<void> {
  await pruneSet(today, retentionDays, STORAGE_KEYS.FOCUS_DAYS, focusDayKey);
  await pruneSet(
    today,
    clampTitleRetention(titleRetentionDays, retentionDays),
    STORAGE_KEYS.FOCUS_TITLE_DAYS,
    focusTitleDayKey,
  );
}

export function pruneFocusData(
  retentionDays: number,
  now = Date.now(),
  titleRetentionDays = DEFAULT_TITLE_RETENTION_DAYS,
): Promise<void> {
  return enqueue(() => pruneLocked(localDateKey(now), retentionDays, titleRetentionDays));
}

export function addFocusDeltas(
  deltas: MinuteDelta[],
  retentionDays: number,
  now = Date.now(),
  titleRetentionDays = DEFAULT_TITLE_RETENTION_DAYS,
): Promise<void> {
  if (deltas.length === 0) return Promise.resolve();
  return enqueue(async () => {
    const dates = [...new Set(deltas.map(d => localDateKey(d.minute * 60_000)))];
    const current = await getFocusDays(dates);
    const changed = applyDeltas(current, deltas);
    const index = await getFocusIndex();
    const isNewDay = dates.some(d => !(d in index));
    const writes: Record<string, unknown> = {};
    for (const [date, day] of Object.entries(changed)) {
      writes[focusDayKey(date)] = day;
      index[date] = { minutes: true };
    }
    writes[STORAGE_KEYS.FOCUS_DAYS] = index;

    const titled = deltas.filter(d => d.titles);
    if (titled.length > 0) {
      const titleDates = [...new Set(titled.map(d => localDateKey(d.minute * 60_000)))];
      const titleChanged = applyTitleDeltas(await getTitleDays(titleDates), titled);
      const titleIndex = await getTitleIndex();
      for (const [date, day] of Object.entries(titleChanged)) {
        writes[focusTitleDayKey(date)] = day;
        titleIndex[date] = { minutes: true };
      }
      writes[STORAGE_KEYS.FOCUS_TITLE_DAYS] = titleIndex;
    }

    await chrome.storage.local.set(writes);
    // Pruning once per new day is enough and keeps the minute writes cheap.
    if (isNewDay) await pruneLocked(localDateKey(now), retentionDays, titleRetentionDays);
  });
}

// PT-12: rewrites every stored title day with one new rule. Returns the
// number of days that changed.
export function applyTitleRuleToStored(rule: FocusTitleRule): Promise<number> {
  return enqueue(async () => {
    const dates = Object.keys(await getTitleIndex());
    const days = await getTitleDays(dates);
    const writes: Record<string, unknown> = {};
    for (const date of dates) {
      const day = days[date];
      if (!day) continue;
      const next = applyRuleToTitleDay(day, rule);
      if (JSON.stringify(next) !== JSON.stringify(day)) writes[focusTitleDayKey(date)] = next;
    }
    if (Object.keys(writes).length > 0) await chrome.storage.local.set(writes);
    return Object.keys(writes).length;
  });
}

export function deleteAllFocusData(): Promise<void> {
  return enqueue(async () => {
    const index = await getFocusIndex();
    const titleIndex = await getTitleIndex();
    await chrome.storage.local.remove([
      ...Object.keys(index).map(focusDayKey),
      ...Object.keys(titleIndex).map(focusTitleDayKey),
      STORAGE_KEYS.FOCUS_DAYS,
      STORAGE_KEYS.FOCUS_TITLE_DAYS,
      STORAGE_KEYS.FOCUS_TRACKER,
      STORAGE_KEYS.FOCUS_CHECKIN,
    ]);
  });
}

function csvCell(value: string | number): string {
  const s = String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// One CSV with three row kinds per hour: the active clock time, one row per
// category and one row per domain. Title rows follow per day (titles have no
// hour), with the domain in the last column.
export function focusDaysToCsv(days: FocusDay[], titleDays: FocusTitleDay[] = []): string {
  const rows: Array<Array<string | number>> = [
    ['date', 'hour', 'record', 'name', 'focused_ms', 'audible_ms', 'total_ms', 'domain'],
  ];
  for (const day of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const hours = Object.keys(day.hours).map(Number).sort((a, b) => a - b);
    for (const h of hours) {
      const b = day.hours[String(h)];
      rows.push([day.date, h, 'active', '', '', '', b.active, '']);
      for (const cat of ['distracting', 'work', 'neutral'] as const) {
        rows.push([day.date, h, 'category', cat, '', '', b[cat], '']);
      }
      for (const [domain, u] of Object.entries(b.d).sort((x, y) => x[0].localeCompare(y[0]))) {
        rows.push([day.date, h, 'domain', domain, u.f, u.a, u.f + u.a, domain]);
      }
    }
  }
  for (const day of [...titleDays].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const [domain, titles] of Object.entries(day.total).sort((x, y) => x[0].localeCompare(y[0]))) {
      for (const [title, u] of Object.entries(titles).sort((x, y) => x[0].localeCompare(y[0]))) {
        rows.push([day.date, '', 'title', title, u.f, u.a, u.f + u.a, domain]);
      }
    }
  }
  return rows.map(r => r.map(csvCell).join(',')).join('\n') + '\n';
}

export async function exportFocusData(format: 'csv' | 'json'): Promise<string> {
  const index = await getFocusIndex();
  const map = await getFocusDays(Object.keys(index).sort());
  const days = Object.values(map).filter((d): d is FocusDay => !!d);
  const titleMap = await getTitleDays(Object.keys(await getTitleIndex()).sort());
  // Minute data is an internal detail; the export keeps the day totals.
  const titleDays = Object.values(titleMap)
    .filter((d): d is FocusTitleDay => !!d)
    .map(d => ({ date: d.date, total: d.total }));
  if (format === 'csv') return focusDaysToCsv(days, titleDays);
  return JSON.stringify({ exportedAt: new Date().toISOString(), days, titles: titleDays }, null, 2);
}
