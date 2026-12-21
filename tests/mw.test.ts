import { describe, expect, it } from 'vitest';
import {
  MW_DAILY_LIMIT,
  mwLookup,
  MwUnavailableError,
  pickMwAudio,
  type MwDeps,
} from '../src/common/pronAudio/mw';
import type { MwUsage } from '../src/common/types';

const SHIP = [
  { meta: { id: 'ship-noun', stems: ['ship', 'ships'] }, hwi: { hw: 'ship', prs: [{ mw: 'ˈʃɪp', sound: { audio: 'ship0001' } }] } },
];

function makeDeps(body: unknown, over: Partial<MwDeps> = {}) {
  const urls: string[] = [];
  let usage: MwUsage | null = null;
  const deps: MwDeps = {
    fetchFn: (async (url: string) => {
      urls.push(url);
      return typeof body === 'string'
        ? new Response(body, { status: 200 })
        : new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch,
    getUsage: async () => usage,
    saveUsage: async (u) => {
      usage = u;
    },
    today: () => '2026-01-01',
    ...over,
  };
  return { deps, urls, getUsage: () => usage };
}

describe('pickMwAudio', () => {
  it('returns the audio file of the matching headword', () => {
    expect(pickMwAudio(SHIP, 'ship')).toBe('ship0001');
  });
  it('matches an inflected form through stems', () => {
    expect(pickMwAudio(SHIP, 'ships')).toBe('ship0001');
  });
  it('returns null for suggestions, empty lists and unrelated entries', () => {
    expect(pickMwAudio(['sheep', 'shop'], 'shpi')).toBeNull();
    expect(pickMwAudio([], 'ship')).toBeNull();
    expect(pickMwAudio(SHIP, 'shipment')).toBeNull();
  });
  it('skips entries without audio', () => {
    const json = [{ hwi: { hw: 'ship', prs: [{ mw: 'x' }] } }, ...SHIP];
    expect(pickMwAudio(json, 'ship')).toBe('ship0001');
  });
});

describe('mwLookup', () => {
  it('calls the Learner API with the key and parses the audio file', async () => {
    const { deps, urls } = makeDeps(SHIP);
    expect(await mwLookup('Ship', 'abc', deps)).toBe('ship0001');
    expect(urls[0]).toBe('https://www.dictionaryapi.com/api/v3/references/learners/json/ship?key=abc');
  });

  it('returns null for a suggestion list', async () => {
    const { deps } = makeDeps(['sheep', 'shop']);
    expect(await mwLookup('shpi', 'abc', deps)).toBeNull();
  });

  it('returns null for an empty reply', async () => {
    const { deps } = makeDeps([]);
    expect(await mwLookup('zzzz', 'abc', deps)).toBeNull();
  });

  it('throws unavailable for a rejected key (plain text reply)', async () => {
    const { deps } = makeDeps('Invalid API key. Not subscribed for this reference.');
    await expect(mwLookup('ship', 'bad', deps)).rejects.toBeInstanceOf(MwUnavailableError);
  });

  it('does not call the network without a key', async () => {
    const { deps, urls } = makeDeps(SHIP);
    expect(await mwLookup('ship', '  ', deps)).toBeNull();
    expect(urls).toHaveLength(0);
  });

  it('counts every network call and stops at the daily cap', async () => {
    const { deps, urls, getUsage } = makeDeps(SHIP);
    await mwLookup('ship', 'abc', deps);
    await mwLookup('ship', 'abc', deps);
    expect(getUsage()).toEqual({ date: '2026-01-01', count: 2 });

    const capped = makeDeps(SHIP);
    await capped.deps.saveUsage({ date: '2026-01-01', count: MW_DAILY_LIMIT });
    await expect(mwLookup('ship', 'abc', capped.deps)).rejects.toMatchObject({ reason: 'limit' });
    expect(capped.urls).toHaveLength(0);
    expect(urls).toHaveLength(2);
  });

  it('resets the counter on a new local day', async () => {
    const { deps, getUsage } = makeDeps(SHIP);
    await deps.saveUsage({ date: '2025-12-31', count: MW_DAILY_LIMIT });
    expect(await mwLookup('ship', 'abc', deps)).toBe('ship0001');
    expect(getUsage()).toEqual({ date: '2026-01-01', count: 1 });
  });
});
