import { describe, expect, it } from 'vitest';
import { domainFromUrl, normalizeDomainInput } from '../src/common/focus/domain';
import { classify, domainMatches, inTimeRange, setDomainCategory } from '../src/common/focus/classify';
import { DEFAULT_SETTINGS } from '../src/common/types';

function at(h: number, m = 0): number {
  return new Date(2026, 11, 10, h, m).getTime();
}

describe('domainFromUrl', () => {
  it('keeps only the host, without www or m', () => {
    expect(domainFromUrl('https://www.youtube.com/watch?v=abc')).toBe('youtube.com');
    expect(domainFromUrl('https://m.facebook.com/home.php')).toBe('facebook.com');
    expect(domainFromUrl('https://music.youtube.com/')).toBe('music.youtube.com');
  });

  it('groups local files and browser pages', () => {
    expect(domainFromUrl('file:///Users/a/doc.pdf')).toBe('local files');
    expect(domainFromUrl('chrome://newtab/')).toBe('browser');
    expect(domainFromUrl('chrome-extension://abc/index.html')).toBe('browser');
  });

  it('returns null for empty or bad input', () => {
    expect(domainFromUrl(undefined)).toBeNull();
    expect(domainFromUrl('not a url')).toBeNull();
  });
});

describe('normalizeDomainInput', () => {
  it('accepts URLs and bare domains', () => {
    expect(normalizeDomainInput('https://www.YouTube.com/x')).toBe('youtube.com');
    expect(normalizeDomainInput(' reddit.com ')).toBe('reddit.com');
  });

  it('rejects input that is not a domain', () => {
    expect(normalizeDomainInput('')).toBeNull();
    expect(normalizeDomainInput('hello')).toBeNull();
  });
});

describe('classify', () => {
  const settings = {
    focusDistractingDomains: [...DEFAULT_SETTINGS.focusDistractingDomains],
    focusWorkDomains: ['github.com', 'studio.youtube.com'],
    focusTimeRules: [{ domain: 'messenger.com', category: 'work' as const, from: '09:00', to: '18:00' }],
  };

  it('ships the default Distracting list and treats unknown as Neutral', () => {
    for (const d of ['youtube.com', 'facebook.com', 'instagram.com', 'tiktok.com', 'x.com', 'reddit.com']) {
      expect(classify(d, at(12), settings)).toBe('distracting');
    }
    expect(classify('discord.com', at(12), settings)).toBe('neutral');
    expect(classify('example.org', at(12), settings)).toBe('neutral');
  });

  it('matches subdomains and prefers the more specific entry', () => {
    expect(classify('music.youtube.com', at(12), settings)).toBe('distracting');
    expect(classify('studio.youtube.com', at(12), settings)).toBe('work');
    expect(domainMatches('notyoutube.com', 'youtube.com')).toBe(false);
  });

  it('applies time-of-day rules only inside the range', () => {
    expect(classify('messenger.com', at(10), settings)).toBe('work');
    expect(classify('messenger.com', at(18), settings)).toBe('neutral');
  });

  it('handles ranges over midnight', () => {
    const range = { from: '22:00', to: '06:00' };
    expect(inTimeRange(23 * 60, range)).toBe(true);
    expect(inTimeRange(5 * 60 + 59, range)).toBe(true);
    expect(inTimeRange(6 * 60, range)).toBe(false);
    expect(inTimeRange(12 * 60, range)).toBe(false);
  });

  it('moves a domain between lists', () => {
    const moved = setDomainCategory(settings, 'github.com', 'distracting');
    expect(moved.focusWorkDomains).not.toContain('github.com');
    expect(moved.focusDistractingDomains).toContain('github.com');
    const neutral = setDomainCategory(moved, 'github.com', 'neutral');
    expect(neutral.focusDistractingDomains).not.toContain('github.com');
    expect(neutral.focusWorkDomains).not.toContain('github.com');
  });
});
