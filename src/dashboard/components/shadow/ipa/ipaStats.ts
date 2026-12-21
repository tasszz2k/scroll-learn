import type { IpaStudyStats } from '../../../../common/types';

export const MAX_DAILY_DAYS = 60;

export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = (d.getMonth() + 1).toString().padStart(2, '0');
  const day = d.getDate().toString().padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Immutable: add one attempt for a sound on a day and drop days past the cap.
export function bumpDailyCount(
  stats: IpaStudyStats,
  dateKey: string,
  symbol: string,
  maxDays: number = MAX_DAILY_DAYS,
): IpaStudyStats {
  const counts = { ...(stats.dailyCounts ?? {}) };
  const day = { ...(counts[dateKey] ?? {}) };
  day[symbol] = (day[symbol] ?? 0) + 1;
  counts[dateKey] = day;
  const keys = Object.keys(counts).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - maxDays))) delete counts[k];
  return { ...stats, dailyCounts: counts };
}

export interface DayCount {
  date: string;
  count: number;
}

// Last `days` days ending today, oldest first. Missing days count as 0.
export function symbolDailySeries(
  stats: IpaStudyStats | undefined,
  symbol: string,
  today: Date,
  days = 7,
): DayCount[] {
  const out: DayCount[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = localDateKey(d);
    out.push({ date: key, count: stats?.dailyCounts?.[key]?.[symbol] ?? 0 });
  }
  return out;
}
