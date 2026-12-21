import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { lookupOpenDict, parseOpenDict, resetOpenDictState } from '../src/common/pronAudio/opendict';

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf8'));
}

function jsonFetch(body: unknown, status = 200) {
  const calls: string[] = [];
  const fetchFn = (async (url: string) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

beforeEach(() => resetOpenDictState());

describe('parseOpenDict', () => {
  it('keeps accent tags on IPA and drops enpr-only rows', () => {
    const out = parseOpenDict(fixture('opendict-pull.json'));
    expect(out.ipa.find((p) => p.ipa === 'pʊl')?.tags).toEqual(['US', 'UK', 'General-American', 'Received-Pronunciation']);
    expect(out.ipa.some((p) => p.ipa === 'po͝ol')).toBe(false);
    expect(out.ipa.find((p) => p.ipa === 'puːl')?.tags).toEqual([]);
  });

  it('keeps accent, author, license and the Commons page for audio', () => {
    const us = parseOpenDict(fixture('opendict-pull.json')).audio.find((a) => a.accent === 'US');
    expect(us).toEqual({
      url: 'https://upload.wikimedia.org/wikipedia/commons/transcoded/7/77/En-us-pull.ogg/En-us-pull.ogg.mp3',
      accent: 'US',
      credit: {
        author: 'Dvortygirl',
        license: 'CC BY-SA 3.0',
        url: 'https://commons.wikimedia.org/wiki/File:En-us-pull.ogg',
      },
    });
  });

  it('de-duplicates pronunciations and clips repeated across entries', () => {
    const out = parseOpenDict(fixture('opendict-ship.json'));
    expect(out.audio.map((a) => a.url)).toHaveLength(2);
    expect(out.ipa.map((p) => p.ipa)).toEqual(['ˈʃɪp']);
  });

  it('returns empty lists for junk', () => {
    expect(parseOpenDict(null)).toEqual({ ipa: [], audio: [] });
    expect(parseOpenDict({ entries: 'x' })).toEqual({ ipa: [], audio: [] });
  });
});

describe('lookupOpenDict', () => {
  it('fetches the v3 endpoint and parses the body', async () => {
    const { fetchFn, calls } = jsonFetch(fixture('opendict-individual.json'));
    const out = await lookupOpenDict('Individual', { fetchFn });
    expect(calls).toEqual(['https://api.opendictionary.dev/api/v3/entries/en/individual']);
    expect(out?.ipa.some((p) => p.ipa === 'ˌɪndɪˈvɪd͡ʒ(u)əl' && p.tags.includes('General-American'))).toBe(true);
    expect(out?.audio[0].credit.author).toBe('Dvortygirl');
  });

  it('caches per word for the session', async () => {
    const { fetchFn, calls } = jsonFetch(fixture('opendict-pull.json'));
    await lookupOpenDict('pull', { fetchFn });
    await lookupOpenDict(' PULL ', { fetchFn });
    expect(calls).toHaveLength(1);
  });

  it('returns null on 404 (and remembers it) but retries after a network error', async () => {
    const notFound = jsonFetch({}, 404);
    expect(await lookupOpenDict('zzzqq', { fetchFn: notFound.fetchFn })).toBeNull();
    expect(await lookupOpenDict('zzzqq', { fetchFn: notFound.fetchFn })).toBeNull();
    expect(notFound.calls).toHaveLength(1);

    let n = 0;
    const flaky = (async () => {
      n++;
      if (n === 1) throw new Error('offline');
      return new Response(JSON.stringify(fixture('opendict-pull.json')), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await lookupOpenDict('flaky', { fetchFn: flaky })).toBeNull();
    expect(await lookupOpenDict('flaky', { fetchFn: flaky })).not.toBeNull();
  });

  it('returns null on a server error and rejects odd words without a request', async () => {
    const bad = jsonFetch({}, 429);
    expect(await lookupOpenDict('pull', { fetchFn: bad.fetchFn })).toBeNull();
    expect(await lookupOpenDict('a b', { fetchFn: bad.fetchFn })).toBeNull();
    expect(bad.calls).toHaveLength(1);
  });
});
