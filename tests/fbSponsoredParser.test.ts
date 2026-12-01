import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extractSponsored, StreamLineParser, type SponsoredExtract } from '../src/content/fbSponsoredParser';

const FEED = readFileSync(fileURLToPath(new URL('./fixtures/fb-graphql-feed.txt', import.meta.url)), 'utf8');

describe('extractSponsored', () => {
  it('returns advertiser names and ids of sponsored edges only', () => {
    const found = extractSponsored(FEED);
    expect(found.actors).toEqual(['Niềng Răng Hô Up Dental', 'Học Vẽ Cùng Bụi']);
    expect(found.ids).toEqual(['UzpfSTE6MjAwMA==', 'UzpfSTE6MzAwMA==']);
  });

  it('ignores organic stories, comment authors and payloads without ad data', () => {
    const found = extractSponsored(FEED);
    expect(found.actors).not.toContain('Test User A');
    expect(found.actors).not.toContain('Test User B');
    expect(extractSponsored('{"data":{"viewer":{"actors":[{"name":"X"}]}}}')).toEqual({ actors: [], ids: [] });
  });

  it('skips broken lines instead of throwing', () => {
    expect(() => extractSponsored('{"sponsored_data": {broken\nnot json at all')).not.toThrow();
  });
});

describe('StreamLineParser', () => {
  it('parses a stream delivered in arbitrary chunks the same as the full text', () => {
    const parser = new StreamLineParser();
    const found: SponsoredExtract = { actors: [], ids: [] };
    for (let end = 37; end < FEED.length; end += 97) parser.push(FEED.slice(0, end), false, found);
    parser.push(FEED, true, found);
    expect(found).toEqual(extractSponsored(FEED));
  });
});
