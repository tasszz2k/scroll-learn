// Pure detail of one check-in window: what the notification summed up, minute
// by minute, with the page titles behind each domain.

import type { FocusDay, TopDomain, TopTitle } from './aggregate';
import { MIN_LISTED_MS, localDateKey, sumBuckets, topDomains } from './aggregate';
import { normalizeInterval, windowStart } from './checkin';
import type { FocusTitleDay } from './titles';
import { sumTitleRange, topTitles } from './titles';
import type { UsageBucket } from './tracking';
import { MINUTE_MS, emptyBucket } from './tracking';

// A notification can name at most the last hour; anything longer is a broken
// link, and a cap keeps a hand-edited hash from building a huge timeline.
export const MAX_WINDOW_MS = 60 * MINUTE_MS;
const TITLES_PER_DOMAIN = 20;

export interface FocusWindowMinute {
  minute: number; // Epoch minute
  active: number;
  distracting: number;
  work: number;
  neutral: number;
  top: string | null;
}

export interface FocusWindowDetail {
  start: number;
  end: number;
  // false when the minute detail of these days was already rolled up into
  // hours (it is kept for today and yesterday only).
  available: boolean;
  total: UsageBucket;
  minutes: FocusWindowMinute[];
  top: TopDomain[];
  titles: Record<string, TopTitle[]>;
}

export interface FocusWindowSpan {
  start: number;
  end: number;
}

// The last window that has ended, the same one the check-in alarm sums up.
export function latestWindow(now: number, intervalMin: number): FocusWindowSpan {
  const end = windowStart(now, intervalMin);
  return { start: end - normalizeInterval(intervalMin) * MINUTE_MS, end };
}

// Steps by the window's own length, so an hourly summary steps by an hour.
export function shiftWindow(span: FocusWindowSpan, steps: number): FocusWindowSpan {
  const len = span.end - span.start;
  return { start: span.start + steps * len, end: span.end + steps * len };
}

export function windowDates(start: number, end: number): string[] {
  return [...new Set([localDateKey(start), localDateKey(end - 1)])];
}

// "#stats:focus:<start>-<end>" in epoch ms, as the notification click writes it.
export function parseWindowHash(hash: string): FocusWindowSpan | null {
  const m = /^#stats:focus:(\d+)-(\d+)$/.exec(hash);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  if (!(end > start) || end - start > MAX_WINDOW_MS) return null;
  return { start, end };
}

export function buildWindowDetail(
  days: Record<string, FocusDay | undefined>,
  titleDays: Record<string, FocusTitleDay | undefined>,
  start: number,
  end: number,
): FocusWindowDetail {
  const from = Math.floor(start / MINUTE_MS);
  const to = Math.floor(end / MINUTE_MS);
  const dates = windowDates(start, end);
  const byMinute = new Map<number, UsageBucket>();
  for (const date of dates) {
    for (const [key, bucket] of Object.entries(days[date]?.minutes ?? {})) {
      const m = Number(key);
      if (m >= from && m < to) byMinute.set(m, bucket);
    }
  }
  const minutes: FocusWindowMinute[] = [];
  for (let m = from; m < to; m++) {
    const b = byMinute.get(m) ?? emptyBucket();
    minutes.push({
      minute: m,
      active: b.active,
      distracting: b.distracting,
      work: b.work,
      neutral: b.neutral,
      top: topDomains(b, 1)[0]?.domain ?? null,
    });
  }
  const total = sumBuckets(byMinute.values());
  const top = topDomains(total, 20).filter(t => t.ms >= MIN_LISTED_MS);
  const usage = sumTitleRange(dates.map(d => titleDays[d]), start, end);
  const titles: Record<string, TopTitle[]> = {};
  for (const t of top) {
    const list = topTitles(usage, t.domain, TITLES_PER_DOMAIN).filter(x => x.ms >= MIN_LISTED_MS);
    if (list.length > 0) titles[t.domain] = list;
  }
  return {
    start,
    end,
    available: dates.some(d => days[d]?.minutes !== undefined),
    total,
    minutes,
    top,
    titles,
  };
}
