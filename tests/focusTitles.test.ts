import { describe, expect, it } from 'vitest';
import type { FocusTitleRule } from '../src/common/types';
import { DEFAULT_FOCUS_TITLE_RULES, DEFAULT_SETTINGS } from '../src/common/types';
import {
  MAX_TITLES_PER_DOMAIN,
  OTHER_TITLES,
  applyRuleToUsage,
  applyTitleDeltas,
  cleanTitle,
  clampTitleRetention,
  domainRuleMatches,
  mergeTitleUsage,
  parseTitleRulesFile,
  previewTitle,
  processTitle,
  sumTitleRange,
  topTitles,
  urlRuleMatches,
  validateTitleRule,
} from '../src/common/focus/titles';
import type { FocusSnapshot, FocusTab, MinuteDelta, TrackerState } from '../src/common/focus/tracking';
import { EMPTY_TRACKER, MINUTE_MS, advance, countedTargets } from '../src/common/focus/tracking';
import { buildCheckin } from '../src/common/focus/checkin';
import { classify } from '../src/common/focus/classify';

const RULES = DEFAULT_FOCUS_TITLE_RULES;
const T0 = new Date(2026, 11, 10, 10, 0).getTime();

describe('cleanTitle (PT-3)', () => {
  it('removes unread counters', () => {
    expect(cleanTitle('(3) YouTube')).toBe('YouTube');
    expect(cleanTitle('[12] Feed')).toBe('Feed');
    expect(cleanTitle('Inbox (99+) - Mail')).toBe('Inbox - Mail');
    expect(cleanTitle('Chats (4)')).toBe('Chats');
  });

  it('keeps years and other numbers', () => {
    expect(cleanTitle('Movie (2024) - Trailer')).toBe('Movie (2024) - Trailer');
    expect(cleanTitle('Top 10 songs')).toBe('Top 10 songs');
  });

  it('collapses white space and drops empty titles', () => {
    expect(cleanTitle('  a \n  b ')).toBe('a b');
    expect(cleanTitle('   ')).toBeNull();
    expect(cleanTitle(undefined)).toBeNull();
  });

  it('cuts to 100 characters after redaction', () => {
    const long = 'x'.repeat(95) + ' user@example.com tail';
    const out = processTitle(long, 'https://a.com', 'a.com', RULES);
    expect(out).toBe(`${'x'.repeat(95)} [red`);
    expect(Array.from(out ?? '').length).toBe(100);
  });
});

describe('error pages', () => {
  it('drops error page titles', () => {
    expect(processTitle('Site not found · GitHub Pages', 'https://a.github.io/x', 'a.github.io', RULES)).toBeNull();
    expect(processTitle('404 Not Found', 'https://a.com/x', 'a.com', RULES)).toBeNull();
    expect(processTitle('404: Page missing', 'https://a.com/x', 'a.com', RULES)).toBeNull();
    expect(processTitle('Top 404 tips', 'https://a.com/x', 'a.com', RULES)).toBe('Top 404 tips');
  });
});

describe('rule matching (PT-9)', () => {
  it('domain rules cover subdomains and wildcards', () => {
    expect(domainRuleMatches('mybank.com', 'login.mybank.com')).toBe(true);
    expect(domainRuleMatches('*.mybank.com', 'mybank.com')).toBe(true);
    expect(domainRuleMatches('*.mybank.com', 'a.mybank.com')).toBe(true);
    expect(domainRuleMatches('mybank.com', 'notmybank.com')).toBe(false);
    expect(domainRuleMatches('bank*.com', 'bank24.com')).toBe(true);
  });

  it('url rules match host and path, with a prefix when there is no wildcard', () => {
    expect(urlRuleMatches('mail.google.com/mail/*', 'https://mail.google.com/mail/u/0/#inbox')).toBe(true);
    expect(urlRuleMatches('mail.google.com/mail', 'https://mail.google.com/mail/u/0/')).toBe(true);
    expect(urlRuleMatches('docs.google.com/document/*', 'https://docs.google.com/spreadsheets/d/1')).toBe(false);
    expect(urlRuleMatches('example.com/a', 'https://www.example.com/a/b')).toBe(true);
  });

  it('validates rules and rejects a bad regular expression (PT-11)', () => {
    expect(validateTitleRule({ kind: 'title', pattern: '(' })).toMatch(/not a valid/);
    expect(validateTitleRule({ kind: 'title', pattern: '.*' })).toMatch(/empty text/);
    expect(validateTitleRule({ kind: 'title', pattern: 'secret' })).toBeNull();
    expect(validateTitleRule({ kind: 'domain', pattern: 'my bank' })).not.toBeNull();
    expect(validateTitleRule({ kind: 'url', pattern: '' })).toBe('Enter a pattern.');
  });
});

describe('default rules (PT-10)', () => {
  it('hides mail titles', () => {
    expect(processTitle('Re: salary - me@x.com - Gmail', 'https://mail.google.com/mail/u/0/', 'mail.google.com', RULES)).toBe('[hidden]');
    expect(processTitle('Mail - Outlook', 'https://outlook.office.com/mail/', 'outlook.office.com', RULES)).toBe('[hidden]');
  });

  it('redacts emails and long numbers', () => {
    expect(processTitle('Invite from Test.User@Example.com', 'https://cal.com', 'cal.com', RULES)).toBe('Invite from [redacted]');
    expect(processTitle('Order 1234567 shipped', 'https://shop.com', 'shop.com', RULES)).toBe('Order [redacted] shipped');
    expect(processTitle('Room 12345', 'https://shop.com', 'shop.com', RULES)).toBe('Room 12345');
  });

  it('keeps only "Google Search" from search result titles', () => {
    expect(processTitle('my symptoms - Google Search', 'https://www.google.com/search?q=x', 'google.com', RULES)).toBe('Google Search');
  });

  it('a turned-off default rule does nothing', () => {
    const off = RULES.map(r => (r.id === 'default-gmail' ? { ...r, enabled: false } : r));
    expect(processTitle('Inbox', 'https://mail.google.com/mail/', 'mail.google.com', off)).toBe('Inbox');
  });

  it('are the shipped defaults', () => {
    expect(DEFAULT_SETTINGS.focusTitleRules).toEqual(RULES);
    expect(DEFAULT_SETTINGS.focusTitlesInNotifications).toBe(false);
    expect(DEFAULT_SETTINGS.focusTitleRetentionDays).toBe(30);
  });
});

describe('previewTitle (PT-11)', () => {
  it('accepts a URL without a scheme', () => {
    expect(previewTitle('Inbox (3)', 'mail.google.com/mail/u/0', RULES)).toBe('[hidden]');
    expect(previewTitle('(2) Feed', '', RULES)).toBe('Feed');
  });
});

describe('title tracking (PT-1, PT-2)', () => {
  const cls = (domain: string, at: number) => classify(domain, at, DEFAULT_SETTINGS);

  function tab(title: string, extra: Partial<FocusTab> = {}): FocusTab {
    return { tabId: 1, windowId: 1, url: 'https://www.youtube.com/watch?v=1', title, incognito: false, audible: false, ...extra };
  }

  function snap(t: FocusTab): FocusSnapshot {
    return { focusedWindowId: 1, idleState: 'active', activeTabs: [t], trackIncognito: false };
  }

  it('splits time by title, also inside one minute', () => {
    let state: TrackerState = EMPTY_TRACKER;
    const deltas: MinuteDelta[] = [];
    const steps: Array<[number, string]> = [
      [0, 'Video A'],
      [20_000, 'Video B'],
      [45_000, 'Video C'],
      [60_000, 'Video C'],
    ];
    for (const [offset, title] of steps) {
      const r = advance(state, T0 + offset, countedTargets(snap(tab(title))), cls);
      state = r.state;
      deltas.push(...r.deltas);
    }
    const day = applyTitleDeltas({}, deltas)['2026-12-10'];
    expect(topTitles(day.total, 'youtube.com', 5).map(t => [t.title, t.ms])).toEqual([
      ['Video B', 25_000],
      ['Video A', 20_000],
      ['Video C', 15_000],
    ]);
    // The domain total is unchanged by titles.
    expect(deltas.reduce((s, d) => s + d.bucket.d['youtube.com'].f, 0)).toBe(60_000);
    expect(sumTitleRange([day], T0, T0 + MINUTE_MS)['youtube.com']['Video A'].f).toBe(20_000);
  });

  it('counts time with no title when a tab has none', () => {
    const r1 = advance(EMPTY_TRACKER, T0, countedTargets(snap(tab(''))), cls);
    const r2 = advance(r1.state, T0 + 10_000, [], cls);
    expect(r2.deltas[0].titles).toBeUndefined();
    expect(r2.deltas[0].bucket.active).toBe(10_000);
  });
});

describe('title usage', () => {
  it('caps titles per domain and keeps the time', () => {
    let usage = {};
    for (let i = 0; i < MAX_TITLES_PER_DOMAIN + 5; i++) {
      usage = mergeTitleUsage(usage, { 'x.com': { [`Post ${i}`]: { f: 1000, a: 0 } } });
    }
    const titles = (usage as Record<string, Record<string, { f: number }>>)['x.com'];
    expect(Object.keys(titles)).toHaveLength(MAX_TITLES_PER_DOMAIN + 1);
    expect(titles[OTHER_TITLES].f).toBe(5000);
  });

  it('applies a title rule to stored titles and merges equal results', () => {
    const rule: FocusTitleRule = { id: 'r', kind: 'title', pattern: 'falcon|eagle', enabled: true };
    const out = applyRuleToUsage({ 'a.com': { 'Falcon': { f: 1, a: 0 }, 'Eagle': { f: 2, a: 0 } } }, rule);
    expect(out).toEqual({ 'a.com': { '[redacted]': { f: 3, a: 0 } } });
  });

  it('leaves stored titles alone for a URL rule', () => {
    const usage = { 'a.com': { T: { f: 1, a: 0 } } };
    expect(applyRuleToUsage(usage, { id: 'u', kind: 'url', pattern: 'a.com/x', enabled: true })).toBe(usage);
  });

  it('clamps title retention to 7 days up to the data retention', () => {
    expect(clampTitleRetention(30, 90)).toBe(30);
    expect(clampTitleRetention(120, 90)).toBe(90);
    expect(clampTitleRetention(2, 90)).toBe(7);
  });
});

describe('rules file (PT-13)', () => {
  it('imports valid rules and skips broken ones', () => {
    const text = JSON.stringify({
      version: 1,
      rules: [
        { id: 'a', kind: 'domain', pattern: 'bank.com', enabled: true },
        { id: 'a', kind: 'title', pattern: 'x+', replacement: '#', enabled: false },
        { kind: 'title', pattern: '(' },
        { kind: 'other', pattern: 'x' },
      ],
    });
    const parsed = parseTitleRulesFile(text);
    expect(parsed?.skipped).toBe(2);
    expect(parsed?.rules.map(r => [r.kind, r.pattern, r.enabled])).toEqual([
      ['domain', 'bank.com', true],
      ['title', 'x+', false],
    ]);
    expect(new Set(parsed?.rules.map(r => r.id)).size).toBe(2);
    expect(parseTitleRulesFile('not json')).toBeNull();
  });
});

describe('titles in notifications (PT-5)', () => {
  it('shows titles only when they are passed', () => {
    const bucket = { active: 10 * MINUTE_MS, distracting: 10 * MINUTE_MS, work: 0, neutral: 0, d: { 'youtube.com': { f: 10 * MINUTE_MS, a: 0 } } };
    const titles = { 'youtube.com': { 'A very long video title that goes on and on forever': { f: 10 * MINUTE_MS, a: 0 } } };
    const plain = buildCheckin(bucket, DEFAULT_SETTINGS, 0, false);
    expect(plain.message).toBe('youtube.com 10m');
    const withTitles = buildCheckin(bucket, DEFAULT_SETTINGS, 0, false, titles);
    expect(withTitles.message).toBe('youtube.com 10m - A very long video title that goes on...');
  });
});
