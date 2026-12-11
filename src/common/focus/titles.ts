// Page titles for the personal report (PT-1 to PT-13). Everything here is
// pure: the tracker runs processTitle() before a title enters the open
// segment, so raw titles never reach storage (PT-8).

import type { FocusTitleRule } from '../types';
import type { TopTitle } from './aggregate';
import { localDateKey } from './aggregate';
import { domainMatches } from './classify';
import { domainFromUrl } from './domain';
import type { DomainUsage, MinuteDelta, TitleUsage } from './tracking';
import { MINUTE_MS } from './tracking';

export const HIDDEN_TITLE = '[hidden]';
export const REDACTED_TEXT = '[redacted]';
export const OTHER_TITLES = '[other titles]';
export const MAX_TITLE_LENGTH = 100;
// A feed of short videos can produce hundreds of titles a day. Past this
// count the time still counts, under one shared entry, so a day stays small.
export const MAX_TITLES_PER_DOMAIN = 200;

// Unread counters such as "(3) Inbox" or "Inbox (12+) - Mail". Only 1 to 3
// digits, so a year such as "Movie (2024)" stays.
const LEADING_COUNTER = /^[([]\d{1,3}\+?[)\]]\s*/;
const INLINE_COUNTER = /\s[([]\d{1,3}\+?[)\]](?=\s+[-|:\u2013\u2014]\s|$)/g;

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function cut(text: string): string {
  const chars = Array.from(text);
  return chars.length <= MAX_TITLE_LENGTH ? text : chars.slice(0, MAX_TITLE_LENGTH).join('').trim();
}

// Error pages ("Site not found · GitHub Pages", "404 Not Found") keep the real
// URL, so only the title can tell them apart.
const ERROR_TITLE = /\bnot found\b|^404\b/i;

export function cleanTitle(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const t = collapse(collapse(raw).replace(LEADING_COUNTER, '').replace(INLINE_COUNTER, ''));
  return t || null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
}

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${glob.split('*').map(escapeRegExp).join('.*')}$`, 'i');
}

function hostOf(url: string | undefined | null): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function stripScheme(s: string): string {
  return s.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
}

function stripWww(s: string): string {
  return s.replace(/^(www\d*|m)\./i, '');
}

// "mybank.com" covers its subdomains, like the category lists. "*.mybank.com"
// is the same rule written with a wildcard; other "*" are plain wildcards.
export function domainRuleMatches(pattern: string, domain: string, host = ''): boolean {
  const p = stripScheme(pattern).toLowerCase().split('/')[0];
  if (!p) return false;
  const names = [domain, host].filter(Boolean);
  if (!p.includes('*')) return names.some(n => domainMatches(n, p));
  const bare = p.startsWith('*.') ? p.slice(2) : '';
  if (bare && !bare.includes('*') && names.some(n => domainMatches(n, bare))) return true;
  const re = globToRegExp(p);
  return names.some(n => re.test(n));
}

// Matches host + path + query, without the scheme and "www.". A pattern
// without "*" is a prefix, so "mail.google.com/mail" works as expected.
export function urlRuleMatches(pattern: string, url: string | undefined | null): boolean {
  if (!url) return false;
  let target: string;
  try {
    const u = new URL(url);
    target = `${stripWww(u.hostname.toLowerCase())}${u.pathname}${u.search}`;
  } catch {
    return false;
  }
  const p = stripWww(stripScheme(pattern));
  if (!p) return false;
  return globToRegExp(p.includes('*') ? p : `${p}*`).test(target);
}

export function compileTitlePattern(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, 'gi');
  } catch {
    return null;
  }
}

export function validateTitleRule(rule: Pick<FocusTitleRule, 'kind' | 'pattern'>): string | null {
  const p = rule.pattern.trim();
  if (!p) return 'Enter a pattern.';
  if (rule.kind === 'domain') {
    const host = stripScheme(p).split('/')[0];
    if (!/^[a-z0-9*.-]+$/i.test(host) || !host.replace(/\*/g, '')) return 'Enter a domain such as mybank.com or *.mybank.com.';
    return null;
  }
  if (rule.kind === 'url') {
    if (/\s/.test(p)) return 'A URL pattern cannot contain spaces.';
    return null;
  }
  const re = compileTitlePattern(p);
  if (!re) return 'This is not a valid regular expression.';
  // A pattern that matches empty text would put "[redacted]" between every
  // character.
  if (new RegExp(p, 'i').test('')) return 'The pattern matches empty text. Make it more specific.';
  return null;
}

function hides(rule: FocusTitleRule, domain: string, url: string | undefined | null): boolean {
  if (rule.kind === 'domain') return domainRuleMatches(rule.pattern, domain, hostOf(url));
  if (rule.kind === 'url') return urlRuleMatches(rule.pattern, url);
  return false;
}

function redact(title: string, rules: readonly FocusTitleRule[]): string {
  let t = title;
  for (const rule of rules) {
    if (!rule.enabled || rule.kind !== 'title') continue;
    const re = compileTitlePattern(rule.pattern);
    if (!re) continue;
    t = t.replace(re, rule.replacement ?? REDACTED_TEXT);
  }
  return t;
}

// Clean, hide or redact, then cut. Redaction runs before the cut, so a cut
// can never leave half of an email address behind. Returns null when there
// is no title to store.
export function processTitle(
  raw: string | undefined | null,
  url: string | undefined | null,
  domain: string,
  rules: readonly FocusTitleRule[],
): string | null {
  const cleaned = cleanTitle(raw);
  if (!cleaned || ERROR_TITLE.test(cleaned)) return null;
  if (rules.some(r => r.enabled && hides(r, domain, url))) return HIDDEN_TITLE;
  const t = cut(collapse(redact(cleaned, rules)));
  return t || null;
}

// The settings tester (PT-11): what would be stored for this title and URL.
export function previewTitle(title: string, url: string, rules: readonly FocusTitleRule[]): string | null {
  const withScheme = url.trim() && !/^[a-z][a-z0-9+.-]*:/i.test(url.trim()) ? `https://${url.trim()}` : url.trim();
  const domain = domainFromUrl(withScheme) ?? '';
  return processTitle(title, withScheme || null, domain, rules);
}

function addTitle(into: Record<string, DomainUsage>, title: string, u: DomainUsage): void {
  const key = title in into || Object.keys(into).length < MAX_TITLES_PER_DOMAIN ? title : OTHER_TITLES;
  const cur = into[key] ?? { f: 0, a: 0 };
  into[key] = { f: cur.f + u.f, a: cur.a + u.a };
}

export function mergeTitleUsage(a: TitleUsage, b: TitleUsage): TitleUsage {
  const out: TitleUsage = {};
  for (const [domain, titles] of Object.entries(a)) out[domain] = { ...titles };
  for (const [domain, titles] of Object.entries(b)) {
    const perDomain = (out[domain] ??= {});
    for (const [title, u] of Object.entries(titles)) addTitle(perDomain, title, u);
  }
  return out;
}

export function sumTitleUsage(list: Iterable<TitleUsage>): TitleUsage {
  let out: TitleUsage = {};
  for (const u of list) out = mergeTitleUsage(out, u);
  return out;
}

export function topTitles(usage: TitleUsage, domain: string, n: number): TopTitle[] {
  return Object.entries(usage[domain] ?? {})
    .map(([title, u]) => ({ title, ms: u.f + u.a, focusedMs: u.f, audibleMs: u.a }))
    .filter(t => t.ms > 0)
    .sort((a, b) => b.ms - a.ms || a.title.localeCompare(b.title))
    .slice(0, n);
}

// Rewrites stored usage with one rule (PT-12). URL rules cannot apply,
// because URLs are never stored.
export function applyRuleToUsage(usage: TitleUsage, rule: FocusTitleRule): TitleUsage {
  if (!rule.enabled || rule.kind === 'url') return usage;
  const out: TitleUsage = {};
  for (const [domain, titles] of Object.entries(usage)) {
    if (rule.kind === 'domain' && domainRuleMatches(rule.pattern, domain)) {
      const total = Object.values(titles).reduce((acc, u) => ({ f: acc.f + u.f, a: acc.a + u.a }), { f: 0, a: 0 });
      out[domain] = { [HIDDEN_TITLE]: total };
      continue;
    }
    const perDomain: Record<string, DomainUsage> = {};
    for (const [title, u] of Object.entries(titles)) {
      const next = rule.kind === 'title' && title !== HIDDEN_TITLE && title !== OTHER_TITLES
        ? cut(collapse(redact(title, [rule]))) || REDACTED_TEXT
        : title;
      const cur = perDomain[next] ?? { f: 0, a: 0 };
      perDomain[next] = { f: cur.f + u.f, a: cur.a + u.a };
    }
    out[domain] = perDomain;
  }
  return out;
}

// One record per local day. minutes (epoch minute keys) is kept only for
// recent days, like FocusDay, because check-in windows need it.
export interface FocusTitleDay {
  date: string;
  total: TitleUsage;
  minutes?: Record<string, TitleUsage>;
}

export function applyTitleDeltas(
  days: Record<string, FocusTitleDay | undefined>,
  deltas: MinuteDelta[],
): Record<string, FocusTitleDay> {
  const changed: Record<string, FocusTitleDay> = {};
  for (const { minute, titles } of deltas) {
    if (!titles) continue;
    const date = localDateKey(minute * MINUTE_MS);
    const base = changed[date] ?? days[date] ?? { date, total: {}, minutes: {} };
    const minutes = { ...(base.minutes ?? {}) };
    const key = String(minute);
    minutes[key] = mergeTitleUsage(minutes[key] ?? {}, titles);
    changed[date] = { date, total: mergeTitleUsage(base.total, titles), minutes };
  }
  return changed;
}

export function sumTitleRange(days: Iterable<FocusTitleDay | undefined>, start: number, end: number): TitleUsage {
  const from = Math.floor(start / MINUTE_MS);
  const to = Math.floor(end / MINUTE_MS);
  const picked: TitleUsage[] = [];
  for (const day of days) {
    if (!day?.minutes) continue;
    for (const [key, usage] of Object.entries(day.minutes)) {
      const m = Number(key);
      if (m >= from && m < to) picked.push(usage);
    }
  }
  return sumTitleUsage(picked);
}

export function applyRuleToTitleDay(day: FocusTitleDay, rule: FocusTitleRule): FocusTitleDay {
  const out: FocusTitleDay = { date: day.date, total: applyRuleToUsage(day.total, rule) };
  if (day.minutes) {
    out.minutes = Object.fromEntries(Object.entries(day.minutes).map(([k, u]) => [k, applyRuleToUsage(u, rule)]));
  }
  return out;
}

export function clampTitleRetention(titleDays: number, retentionDays: number): number {
  const max = Math.max(7, Math.min(365, Math.round(retentionDays) || 90));
  const n = Math.round(titleDays) || 30;
  return Math.max(7, Math.min(max, n));
}

export function newTitleRuleId(): string {
  return `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

// Import (PT-13): keeps only well-formed rules and reports how many were
// dropped, so a hand-edited file cannot store a broken regular expression.
export function parseTitleRulesFile(text: string): { rules: FocusTitleRule[]; skipped: number } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const list = Array.isArray(data) ? data : (data as { rules?: unknown })?.rules;
  if (!Array.isArray(list)) return null;
  const rules: FocusTitleRule[] = [];
  const ids = new Set<string>();
  let skipped = 0;
  for (const item of list) {
    const r = item as Partial<FocusTitleRule>;
    const kind = r?.kind;
    if ((kind !== 'domain' && kind !== 'url' && kind !== 'title') || typeof r.pattern !== 'string') {
      skipped++;
      continue;
    }
    if (validateTitleRule({ kind, pattern: r.pattern })) {
      skipped++;
      continue;
    }
    const id = typeof r.id === 'string' && r.id && !ids.has(r.id) ? r.id : newTitleRuleId();
    ids.add(id);
    const rule: FocusTitleRule = {
      id,
      kind,
      pattern: r.pattern.trim(),
      enabled: r.enabled !== false,
    };
    if (kind === 'title' && typeof r.replacement === 'string') rule.replacement = r.replacement;
    rules.push(rule);
  }
  return { rules, skipped };
}

export function titleRulesToJson(rules: readonly FocusTitleRule[]): string {
  return JSON.stringify({ version: 1, rules }, null, 2);
}
