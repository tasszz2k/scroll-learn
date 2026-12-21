import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { OpenDictResult } from '../src/common/pronAudio/contracts';
import { expandOptional, isFragment, lookupIpa, rankCandidates } from '../src/common/pronAudio/ipaSources';
import { parseLookup } from '../src/common/pronAudio/lookup';
import { parseOpenDict } from '../src/common/pronAudio/opendict';
import { createMemoryStore } from '../src/common/pronAudio/store';

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf8'));
}

const CMU_INDIVIDUAL = 'ˌɪndəˈvɪdʒuəl';
const openDictIndividual = (): OpenDictResult => parseOpenDict(fixture('opendict-individual.json'));
const freeDictIndividual = () => parseLookup(fixture('freedict-individual.json'));

describe('isFragment', () => {
  it('flags hyphen ends, ellipsis and empty text', () => {
    expect(isFragment('/ˌɪndəˈ-/')).toBe(true);
    expect(isFragment('ˌɪndə-')).toBe(true);
    expect(isFragment('-ɪndə')).toBe(true);
    expect(isFragment('ˈhɛ…')).toBe(true);
    expect(isFragment('')).toBe(true);
  });
  it('flags a transcription much shorter than the spelling', () => {
    expect(isFragment('ɪnd', 'individual')).toBe(true);
    expect(isFragment('ˈʃɪp', 'ship')).toBe(false);
    expect(isFragment(CMU_INDIVIDUAL, 'individual')).toBe(false);
    expect(isFragment('θru', 'through')).toBe(false);
  });
});

describe('expandOptional', () => {
  it('returns the full form first, then the reduced form', () => {
    expect(expandOptional('/ˌɪndɪˈvɪd͡ʒ(u)əl/')).toEqual(['ˌɪndɪˈvɪd͡ʒuəl', 'ˌɪndɪˈvɪd͡ʒəl']);
    expect(expandOptional('ˈʃɪp')).toEqual(['ˈʃɪp']);
  });
});

describe('rankCandidates', () => {
  it('drops fragments and de-duplicates after normalising, keeping source order', () => {
    const out = rankCandidates([
      { ipa: 'ˈʃip', source: 'cmu' },
      { ipa: 'ˌɪndə-', source: 'opendict' },
      { ipa: 'ˈʃiːp', source: 'opendict' },
      { ipa: 'ˈʃɪp', source: 'freedict' },
    ]);
    expect(out.map((c) => c.source)).toEqual(['cmu', 'freedict']);
  });
});

describe('lookupIpa for "individual"', () => {
  it('uses the CMU form as main and keeps the Open Dictionary forms as others', async () => {
    const out = await lookupIpa('individual', {
      store: createMemoryStore(),
      cmu: async () => [CMU_INDIVIDUAL],
      openDict: async () => openDictIndividual(),
      freeDict: async () => freeDictIndividual(),
    });
    expect(out.main).toEqual({ ipa: CMU_INDIVIDUAL, source: 'cmu' });
    expect(out.others.map((c) => c.source)).toEqual(['opendict', 'opendict']);
    expect(out.others[0].ipa).toBe('ˌɪndɪˈvɪd͡ʒuəl');
    expect(out.others[1].ipa).toBe('ˌɪndɪˈvɪd͡ʒəl');
  });

  it('prefers the expanded optional sound as the Open Dictionary main when CMU is missing', async () => {
    const out = await lookupIpa('individual', {
      store: createMemoryStore(),
      cmu: async () => [],
      openDict: async () => openDictIndividual(),
    });
    expect(out.main).toEqual({ ipa: 'ˌɪndɪˈvɪd͡ʒuəl', source: 'opendict' });
    expect(out.others.map((c) => c.ipa)).toEqual(['ˌɪndɪˈvɪd͡ʒəl']);
  });

  it('never returns a fragment, and ignores UK-only Open Dictionary rows', async () => {
    const out = await lookupIpa('individual', {
      store: createMemoryStore(),
      cmu: async () => [],
      openDict: async () => openDictIndividual(),
    });
    const all = [out.main, ...out.others].map((c) => c?.ipa ?? '');
    expect(all.some((i) => i.endsWith('-'))).toBe(false);
    expect(all.some((i) => i === 'ɪndɪˈvɪd͡ʒʊəl')).toBe(false);
  });

  it('falls back to Free Dictionary last, and the fragment texts there are skipped', async () => {
    expect(freeDictIndividual().ipa).toBe('ˌɘndɘˈvɘd͡ʒɘl');
    const out = await lookupIpa('individual', {
      store: createMemoryStore(),
      cmu: async () => [],
      openDict: async () => null,
      freeDict: async () => freeDictIndividual(),
    });
    expect(out.main).toEqual({ ipa: 'ˌɘndɘˈvɘd͡ʒɘl', source: 'freedict' });
    expect(out.others).toEqual([]);
  });

  it('does not call Free Dictionary when a better source answered', async () => {
    let called = false;
    await lookupIpa('individual', {
      store: createMemoryStore(),
      cmu: async () => [CMU_INDIVIDUAL],
      openDict: async () => null,
      freeDict: async () => {
        called = true;
        return null;
      },
    });
    expect(called).toBe(false);
  });
});

describe('lookupIpa edge cases', () => {
  it('returns nothing for an unknown word and does not cache it', async () => {
    const store = createMemoryStore();
    const out = await lookupIpa('zzzqq', {
      store,
      cmu: async () => [],
      openDict: async () => null,
      freeDict: async () => ({ ipa: '/ˈzzz-/' }),
    });
    expect(out).toEqual({ main: null, others: [] });
    expect(await store.getIpa('zzzqq')).toBeNull();
  });

  it('survives a failing CMU load and does not cache the weaker result', async () => {
    const store = createMemoryStore();
    const out = await lookupIpa('pull', {
      store,
      cmu: async () => {
        throw new Error('load failed');
      },
      openDict: async () => parseOpenDict(fixture('opendict-pull.json')),
    });
    expect(out.main).toEqual({ ipa: 'pʊl', source: 'opendict' });
    expect(await store.getIpa('pull')).toBeNull();
  });

  it('caches a successful result and serves it without any source call', async () => {
    const store = createMemoryStore();
    await lookupIpa('ship', { store, cmu: async () => ['ˈʃɪp'], openDict: async () => null, now: () => 42 });
    expect((await store.getIpa('ship'))?.createdAt).toBe(42);
    const out = await lookupIpa('ship', {
      store,
      cmu: async () => {
        throw new Error('not called');
      },
      openDict: async () => {
        throw new Error('not called');
      },
    });
    expect(out.main).toEqual({ ipa: 'ˈʃɪp', source: 'cmu' });
  });

  it('rejects words with unsupported characters', async () => {
    const out = await lookupIpa('a b', { store: createMemoryStore(), cmu: async () => ['x'] });
    expect(out).toEqual({ main: null, others: [] });
  });
});
