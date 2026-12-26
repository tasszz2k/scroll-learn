import { describe, expect, it } from 'vitest';
import { displayIpa, ipaLabel, ipaToSymbols, normalizeIpa, pickDrillSymbol } from '../src/common/pronAudio/ipa';
import { parseLookup } from '../src/common/pronAudio/lookup';
import {
  NEGATIVE_TTL_MS,
  resolveWordAudio,
  type ResolveDeps,
  applySourceOrder,
  startAfter,
} from '../src/common/pronAudio/resolve';
import {
  googleUrl,
  mwAudioUrl,
  oxfordUrl,
  sortCommonsUrls,
} from '../src/common/pronAudio/sources';
import { MwUnavailableError } from '../src/common/pronAudio/mw';
import { createMemoryStore } from '../src/common/pronAudio/store';

const SYMBOLS = [
  'iː', 'ɪ', 'e', 'æ', 'ʌ', 'ə', 'ɜː', 'uː', 'ʊ', 'ɔː', 'ɒ', 'ɑː',
  'eɪ', 'aɪ', 'ɔɪ', 'aʊ', 'oʊ', 'ɪə', 'eə', 'ʊə',
  'p', 'b', 't', 'd', 'k', 'ɡ', 'f', 'v', 'θ', 'ð', 's', 'z', 'ʃ', 'ʒ', 'h',
  'tʃ', 'dʒ', 'm', 'n', 'ŋ', 'l', 'r', 'j', 'w',
];
const VOWELS = SYMBOLS.slice(0, 20);

describe('sources', () => {
  it('builds Oxford paths with padding', () => {
    expect(oxfordUrl('ship')).toContain('/us_pron/s/shi/ship_/ship__us_1.mp3');
    expect(oxfordUrl('busy')).toContain('/us_pron/b/bus/busy_/busy__us_1.mp3');
    expect(oxfordUrl('go')).toContain('/us_pron/g/go_/go___/go__us_1.mp3');
    expect(oxfordUrl("don't")).toBeNull();
  });
  it('builds Google paths for both accents', () => {
    expect(googleUrl('Sheep')).toMatch(/sheep--_us_1\.mp3$/);
    expect(googleUrl('a b')).toBeNull();
  });
  it('sorts US Commons audio first', () => {
    expect(sortCommonsUrls(['https://x/a-uk.mp3', 'https://x/a-us.mp3', 'https://x/a-au.mp3'])[0]).toContain('-us.');
  });
});

describe('mwAudioUrl', () => {
  const base = 'https://media.merriam-webster.com/audio/prons/en/us/mp3/';
  it('uses the first letter folder', () => {
    expect(mwAudioUrl('ship0001')).toBe(`${base}s/ship0001.mp3`);
  });
  it('uses bix and gg folders', () => {
    expect(mwAudioUrl('bixby001')).toBe(`${base}bix/bixby001.mp3`);
    expect(mwAudioUrl('gg0001')).toBe(`${base}gg/gg0001.mp3`);
  });
  it('uses the number folder for digits and punctuation', () => {
    expect(mwAudioUrl('3d000001')).toBe(`${base}number/3d000001.mp3`);
    expect(mwAudioUrl('_x0001')).toBe(`${base}number/_x0001.mp3`);
  });
});

describe('ipa', () => {
  it('adds length marks to US IPA', () => {
    expect(ipaToSymbols('/ʃip/', SYMBOLS).map((t) => t.symbol)).toEqual(['ʃ', 'iː', 'p']);
    expect(ipaToSymbols('/ʃɪp/', SYMBOLS).map((t) => t.symbol)).toEqual(['ʃ', 'ɪ', 'p']);
    expect(ipaToSymbols('/fuːl/', SYMBOLS).map((t) => t.symbol)).toEqual(['f', 'uː', 'l']);
    expect(ipaToSymbols('/fʊl/', SYMBOLS).map((t) => t.symbol)).toEqual(['f', 'ʊ', 'l']);
  });
  it('keeps word-final i short after another vowel only', () => {
    expect(pickDrillSymbol('/ˈbɪzi/', SYMBOLS, VOWELS)).toBe('ɪ');
    expect(ipaToSymbols('/ˈbɪzi/', SYMBOLS).map((t) => t.symbol)).toEqual(['b', 'ɪ', 'z', 'ɪ']);
    expect(ipaToSymbols('/si/', SYMBOLS).map((t) => t.symbol)).toEqual(['s', 'iː']);
  });
  it('picks the stressed vowel', () => {
    expect(pickDrillSymbol('/pəˈlis/', SYMBOLS, VOWELS)).toBe('iː');
    expect(pickDrillSymbol('/ˈiːvnɪŋ/', SYMBOLS, VOWELS)).toBe('iː');
    expect(pickDrillSymbol('/ˈwɪmɪn/', SYMBOLS, VOWELS)).toBe('ɪ');
  });
  it('maps rhotic and glide vowels', () => {
    expect(normalizeIpa('nɪr')).toBe('nɪə');
    expect(normalizeIpa('hɛr')).toBe('heə');
    expect(normalizeIpa('vɛri')).toBe('verɪ');
    expect(ipaToSymbols('/ɡoʊ/', SYMBOLS).map((t) => t.symbol)).toEqual(['ɡ', 'oʊ']);
    expect(ipaToSymbols('/tʃɪp/', SYMBOLS).map((t) => t.symbol)).toEqual(['tʃ', 'ɪ', 'p']);
  });
  it('writes screen IPA like Cambridge US', () => {
    expect(displayIpa('ˈtu')).toBe('ˈtuː');
    expect(displayIpa('ˈhɑt')).toBe('ˈhɑːt');
    expect(displayIpa('ˈlɔ')).toBe('ˈlɔː');
    expect(displayIpa('ˈbɛd')).toBe('ˈbed');
    expect(displayIpa('ˈbɝd')).toBe('ˈbɝːd');
    expect(displayIpa('ˈwɜːrk')).toBe('ˈwɝːk');
    expect(displayIpa('ˈdɑktɚ')).toBe('ˈdɑːktɚ');
    expect(displayIpa('ˈnɪɹ')).toBe('ˈnɪr');
    expect(displayIpa('ˈɛɹ')).toBe('ˈer');
    expect(displayIpa('ˈtʊɹ')).toBe('ˈtʊr');
    expect(displayIpa('ˈbɑdi')).toBe('ˈbɑːdi');
  });
  it('labels lab symbols like Cambridge US without changing their ids', () => {
    expect(['e', 'ɜː', 'ɑː', 'ɪə', 'eə', 'ʊə'].map(ipaLabel)).toEqual(['e', 'ɝː', 'ɑː', 'ɪr', 'er', 'ʊr']);
    expect(ipaLabel('uː')).toBe('uː');
  });
  it('returns null when no vowel maps', () => {
    expect(pickDrillSymbol('/ʃ/', SYMBOLS, VOWELS)).toBeNull();
  });
});

describe('parseLookup', () => {
  it('prefers the phonetic that has a US recording', () => {
    const out = parseLookup([
      {
        phonetics: [
          { text: '/ʃiːp/', audio: 'https://a/sheep-uk.mp3' },
          { text: '/ʃip/', audio: 'https://a/sheep-us.mp3' },
        ],
      },
    ]);
    expect(out.ipa).toBe('ʃip');
    expect(out.audioUrls[0]).toContain('-us.');
  });
  it('handles junk input', () => {
    expect(parseLookup(null)).toEqual({ ipa: null, audioUrls: [] });
    expect(parseLookup({ title: 'No Definitions Found' })).toEqual({ ipa: null, audioUrls: [] });
  });
});

function makeDeps(responses: Record<string, 'ok' | number>, over: Partial<ResolveDeps> = {}) {
  const calls: string[] = [];
  const store = createMemoryStore();
  const deps: ResolveDeps = {
    store,
    now: () => 1_000_000,
    getMwKey: async () => '',
    mw: async () => 'ship0001',
    openDict: async () => ({
      ipa: [],
      audio: [{ url: 'https://c/x-us.mp3', accent: 'US', credit: { author: 'Ann', license: 'CC BY 4.0', url: 'https://c/page' } }],
    }),
    fetchFn: (async (url: string) => {
      calls.push(url);
      const key = Object.keys(responses).find((k) => url.includes(k));
      const r = key ? responses[key] : 404;
      if (r === 'ok') {
        return new Response(new Blob([new Uint8Array(2000)], { type: 'audio/mpeg' }), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        });
      }
      return new Response('nope', { status: r as number });
    }) as unknown as typeof fetch,
    ...over,
  };
  return { deps, calls, store };
}

describe('startAfter', () => {
  it('continues with the next source and wraps around', () => {
    expect(startAfter(['cambridge', 'oxford', 'google-us', 'opendict'], 'google-us'))
      .toEqual(['opendict', 'cambridge', 'oxford']);
    expect(startAfter(['oxford', 'google-us'], 'mw')).toEqual(['oxford', 'google-us']);
  });
});

describe('resolveWordAudio', () => {
  it('uses Oxford first', async () => {
    const { deps, calls } = makeDeps({ oxfordlearners: 'ok', gstatic: 'ok' });
    const out = await resolveWordAudio('ship', deps);
    expect(out?.source).toBe('oxford');
    expect(calls).toHaveLength(1);
  });

  it('falls through to Google, then Open Dictionary, and never to a UK voice', async () => {
    const a = makeDeps({ '--_us_1': 'ok' });
    expect((await resolveWordAudio('ship', a.deps))?.source).toBe('google-us');

    const b = makeDeps({ 'c/x-us.mp3': 'ok' });
    expect((await resolveWordAudio('ship', b.deps))?.source).toBe('opendict');

    const c = makeDeps({ '--_gb_1': 'ok' });
    expect(await resolveWordAudio('ship', c.deps)).toBeNull();
  });

  it('returns null when every source fails', async () => {
    const { deps } = makeDeps({});
    expect(await resolveWordAudio('ship', deps)).toBeNull();
  });

  it('serves the second call from cache without fetching', async () => {
    const { deps, calls } = makeDeps({ oxfordlearners: 'ok' });
    await resolveWordAudio('ship', deps);
    const before = calls.length;
    const again = await resolveWordAudio('ship', deps);
    expect(again?.source).toBe('oxford');
    expect(calls.length).toBe(before);
  });

  it('does not retry a failed source inside the negative TTL, and retries after it', async () => {
    let now = 1_000_000;
    const { deps, calls } = makeDeps({}, { now: () => now });
    await resolveWordAudio('zzzz', deps);
    const first = calls.length;
    await resolveWordAudio('zzzz', deps);
    expect(calls.length).toBe(first);
    now += NEGATIVE_TTL_MS + 1;
    await resolveWordAudio('zzzz', deps);
    expect(calls.length).toBeGreaterThan(first);
  });

  it('rejects clips that are too small', async () => {
    const { deps } = makeDeps({}, {
      fetchFn: (async () =>
        new Response(new Blob([new Uint8Array(10)]), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        })) as unknown as typeof fetch,
    });
    expect(await resolveWordAudio('ship', deps)).toBeNull();
  });
});

describe('resolveWordAudio with Merriam-Webster and Open Dictionary', () => {
  const clip = (u: string, accent: string | null = 'US') => ({ url: u, accent, credit: { author: 'Ann', license: 'CC BY 4.0' } });

  it('tries mw first when a key is set, and skips it without a key', async () => {
    const withKey = makeDeps({ 'merriam-webster': 'ok', oxfordlearners: 'ok' }, { getMwKey: async () => 'k' });
    const out = await resolveWordAudio('ship', withKey.deps);
    expect(out?.source).toBe('mw');
    expect(withKey.calls[0]).toBe('https://media.merriam-webster.com/audio/prons/en/us/mp3/s/ship0001.mp3');

    const noKey = makeDeps({ oxfordlearners: 'ok' });
    const out2 = await resolveWordAudio('ship', noKey.deps);
    expect(out2?.source).toBe('oxford');
    expect(noKey.calls.some((c) => c.includes('merriam'))).toBe(false);
  });

  it('falls back to oxford when mw has no audio, and negative-caches it', async () => {
    let mwCalls = 0;
    const { deps } = makeDeps(
      { oxfordlearners: 'ok' },
      { getMwKey: async () => 'k', mw: async () => { mwCalls++; return null; } },
    );
    expect((await resolveWordAudio('ship', deps))?.source).toBe('oxford');
    expect((await resolveWordAudio('ship', deps))?.source).toBe('oxford');
    expect(mwCalls).toBe(1);
  });

  it('does not negative-cache an unavailable mw (cap or error)', async () => {
    let mwCalls = 0;
    const { deps } = makeDeps(
      { '--_us_1': 'ok' },
      {
        getMwKey: async () => 'k',
        mw: async () => {
          mwCalls++;
          throw new MwUnavailableError('limit');
        },
      },
    );
    expect((await resolveWordAudio('ship', deps))?.source).toBe('google-us');
    await resolveWordAudio('sheep', deps);
    await resolveWordAudio('ship', deps);
    expect(mwCalls).toBe(3);
  });

  it('uses only US clips without an article prefix, at most 2, and returns credit', async () => {
    const { deps, calls } = makeDeps(
      { 'c/ok2.mp3': 'ok' },
      {
        openDict: async () => ({
          ipa: [],
          audio: [
            clip('https://c/En-us-the_ship.mp3'),
            clip('https://c/En-uk-ship.mp3', 'UK'),
            clip('https://c/En-us-to_ship.mp3'),
            clip('https://c/ok1.mp3'),
            clip('https://c/ok2.mp3'),
            clip('https://c/ok3.mp3'),
          ],
        }),
      },
    );
    const out = await resolveWordAudio('ship', deps);
    expect(out?.source).toBe('opendict');
    expect(out?.credit).toEqual({ author: 'Ann', license: 'CC BY 4.0' });
    const od = calls.filter((c) => c.startsWith('https://c/'));
    expect(od).toEqual(['https://c/ok1.mp3', 'https://c/ok2.mp3']);
  });

  it('returns the credit of a cached opendict clip', async () => {
    const credits = new Map<string, { author?: string }>();
    const { deps } = makeDeps(
      { 'c/x-us.mp3': 'ok' },
      {
        getCredit: async (k) => credits.get(k) ?? null,
        putCredit: async (k, c) => void credits.set(k, c),
      },
    );
    const first = await resolveWordAudio('ship', deps);
    expect(first?.credit?.author).toBe('Ann');
    const again = await resolveWordAudio('ship', deps);
    expect(again?.source).toBe('opendict');
    expect(again?.credit?.author).toBe('Ann');
  });

  it('returns no credit for a cached opendict clip when credits are unavailable', async () => {
    const { deps } = makeDeps({ 'c/x-us.mp3': 'ok' });
    await resolveWordAudio('ship', deps);
    expect((await resolveWordAudio('ship', deps))?.credit).toBeUndefined();
  });
});

describe('source order', () => {
  it('reorders and drops sources', () => {
    const steps = ['mw', 'oxford', 'google-us'].map((source) => ({ source }));
    expect(applySourceOrder(steps, ['google-us', 'oxford']).map((s) => s.source)).toEqual(['google-us', 'oxford']);
    expect(applySourceOrder(steps, [])).toEqual([]);
  });

  it('tries the preferred source first', async () => {
    const { deps, calls } = makeDeps({ oxfordlearners: 'ok', gstatic: 'ok' });
    deps.getOrder = async () => ['google-us', 'oxford'];
    const out = await resolveWordAudio('ship', deps);
    expect(out?.source).toBe('google-us');
    expect(calls).toHaveLength(1);
  });
});
