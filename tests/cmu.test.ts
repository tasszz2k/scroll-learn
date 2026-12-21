import { afterEach, describe, expect, it, vi } from 'vitest';
import { arpabetToIpa } from '../scripts/build-cmu-ipa.mjs';
import { lookupCmu } from '../src/common/pronAudio/cmu';

describe('arpabetToIpa', () => {
  it('puts the primary stress before the onset, not before the vowel', () => {
    expect(arpabetToIpa('SH IY1 P')).toBe('ˈʃip');
  });

  it('places primary and secondary stress on syllable onsets', () => {
    expect(arpabetToIpa('IH2 N D AH0 V IH1 JH AH0 W AH0 L')).toBe('ˌɪndəˈvɪdʒəwəl');
  });

  it('gives a medial cluster the longest legal onset', () => {
    expect(arpabetToIpa('IH0 K S T R AH1')).toBe('ɪkˈstɹʌ');
    expect(arpabetToIpa('AH0 S P AY1 ER0')).toBe('əˈspaɪɚ');
  });

  it('keeps illegal onsets split across syllables', () => {
    expect(arpabetToIpa('AH0 T L AE1 N T IH0 K')).toBe('ətˈlæntɪk');
  });

  it('keeps the whole initial cluster in the first onset', () => {
    expect(arpabetToIpa('S T R AO1 NG')).toBe('ˈstɹɔŋ');
  });

  it('splits the stressed syllable of a j cluster after a nasal', () => {
    expect(arpabetToIpa('K AH0 M Y UW1 T')).toBe('kəˈmjut');
  });

  it('maps AH and ER by stress', () => {
    expect(arpabetToIpa('AH0')).toBe('ə');
    expect(arpabetToIpa('AH1')).toBe('ˈʌ');
    expect(arpabetToIpa('M AH1 DH ER0')).toBe('ˈmʌðɚ');
    expect(arpabetToIpa('TH ER1 S T IY0')).toBe('ˈθɝsti');
  });

  it('maps diphthongs, affricates and r', () => {
    expect(arpabetToIpa('CH AY1 L D')).toBe('ˈtʃaɪld');
    expect(arpabetToIpa('B IH1 R')).toBe('ˈbɪɹ');
    expect(arpabetToIpa('B OY1')).toBe('ˈbɔɪ');
  });

  it('writes the NEAR and POOR vowels as /ɪr/ and /ʊr/ like other dictionaries', () => {
    expect(arpabetToIpa('HH IY1 R')).toBe('ˈhɪɹ');
    expect(arpabetToIpa('P UW1 R')).toBe('ˈpʊɹ');
    expect(arpabetToIpa('IY0 K S')).toBe('iks');
  });

  it('omits a mark for unstressed one-syllable words', () => {
    expect(arpabetToIpa('DH AH0')).toBe('ðə');
  });

  it('returns null for unknown phones or empty input', () => {
    expect(arpabetToIpa('XX1 P')).toBeNull();
    expect(arpabetToIpa('')).toBeNull();
  });
});

describe('lookupCmu', () => {
  const map = {
    sheep: 'ˈʃip',
    read: ['ˈɹɛd', 'ˈɹid'],
  };
  const load = async () => map;

  it('returns one string for a single pronunciation', async () => {
    expect(await lookupCmu('sheep', { load })).toEqual(['ˈʃip']);
  });

  it('returns the main pronunciation first, then the variants', async () => {
    expect(await lookupCmu('read', { load })).toEqual(['ˈɹɛd', 'ˈɹid']);
  });

  it('normalizes case and whitespace', async () => {
    expect(await lookupCmu('  SHEEP ', { load })).toEqual(['ˈʃip']);
  });

  it('returns an empty array for a miss or an empty word', async () => {
    expect(await lookupCmu('zzzz', { load })).toEqual([]);
    expect(await lookupCmu('  ', { load })).toEqual([]);
  });

  it('does not match inherited object keys', async () => {
    expect(await lookupCmu('constructor', { load })).toEqual([]);
  });

  it('does not let callers mutate the map through the result', async () => {
    const first = await lookupCmu('read', { load });
    first.push('x');
    expect(await lookupCmu('read', { load })).toEqual(['ˈɹɛd', 'ˈɹid']);
  });
});

describe('lookupCmu default loader', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches once, caches the map, and retries after a failure', async () => {
    vi.stubGlobal('chrome', { runtime: { getURL: (p: string) => `chrome-extension://x/${p}` } });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValue({ ok: true, json: async () => ({ sheep: 'ˈʃip' }) });
    vi.stubGlobal('fetch', fetchMock);

    await expect(lookupCmu('sheep')).rejects.toThrow('HTTP 500');
    expect(await lookupCmu('sheep')).toEqual(['ˈʃip']);
    expect(await lookupCmu('goat')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith('chrome-extension://x/ipa/cmu-us.json');
  });
});
