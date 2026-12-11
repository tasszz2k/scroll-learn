// Domain -> Distracting / Work / Neutral. Pure, so the tracker can classify
// each minute at write time and the UI can show the same answer.

import type { FocusCategory, FocusTimeRange, FocusTimeRule, Settings } from '../types';

export type FocusClassifySettings = Pick<
  Settings,
  'focusDistractingDomains' | 'focusWorkDomains' | 'focusTimeRules'
>;

// A listed domain also covers its subdomains: "youtube.com" matches
// "music.youtube.com" but not "notyoutube.com".
export function domainMatches(domain: string, pattern: string): boolean {
  const p = pattern.trim().toLowerCase();
  if (!p) return false;
  return domain === p || domain.endsWith(`.${p}`);
}

export function parseClock(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 24 || min > 59 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

export function minuteOfDay(at: number): number {
  const d = new Date(at);
  return d.getHours() * 60 + d.getMinutes();
}

// Half-open [from, to). from > to wraps over midnight; from === to is the
// whole day, because a zero-length rule would never be useful.
export function inTimeRange(minute: number, range: FocusTimeRange): boolean {
  const from = parseClock(range.from);
  const to = parseClock(range.to);
  if (from === null || to === null) return false;
  if (from === to) return true;
  if (from < to) return minute >= from && minute < to;
  return minute >= from || minute < to;
}

function longestMatch(domain: string, patterns: readonly string[]): number {
  let best = -1;
  for (const p of patterns) {
    if (domainMatches(domain, p)) best = Math.max(best, p.trim().length);
  }
  return best;
}

export function classify(domain: string, at: number, settings: FocusClassifySettings): FocusCategory {
  const minute = minuteOfDay(at);
  let ruleHit: FocusTimeRule | null = null;
  for (const rule of settings.focusTimeRules) {
    if (!domainMatches(domain, rule.domain) || !inTimeRange(minute, rule)) continue;
    if (!ruleHit || rule.domain.length > ruleHit.domain.length) ruleHit = rule;
  }
  if (ruleHit) return ruleHit.category;

  // The more specific entry wins, so "studio.youtube.com" in Work beats
  // "youtube.com" in Distracting. On a tie Distracting wins.
  const distracting = longestMatch(domain, settings.focusDistractingDomains);
  const work = longestMatch(domain, settings.focusWorkDomains);
  if (distracting < 0 && work < 0) return 'neutral';
  return work > distracting ? 'work' : 'distracting';
}

// Moves one domain to a category. Neutral means "in neither list".
export function setDomainCategory(
  settings: Pick<Settings, 'focusDistractingDomains' | 'focusWorkDomains'>,
  domain: string,
  category: FocusCategory,
): Pick<Settings, 'focusDistractingDomains' | 'focusWorkDomains'> {
  const d = domain.trim().toLowerCase();
  const distracting = settings.focusDistractingDomains.filter(x => x !== d);
  const work = settings.focusWorkDomains.filter(x => x !== d);
  if (category === 'distracting') distracting.push(d);
  if (category === 'work') work.push(d);
  return { focusDistractingDomains: distracting, focusWorkDomains: work };
}
