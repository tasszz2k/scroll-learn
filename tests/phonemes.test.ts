import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ipaToSymbols } from '../src/common/pronAudio/ipa';
import {
  PHONEMES,
  PHONEME_BY_SYMBOL,
} from '../src/dashboard/components/shadow/ipa/phonemes';

const WORD_RE = /^[a-z][a-z'-]*$/;
const FIRST_BATCH = ['iː', 'ɪ', 'uː', 'ʊ'];

// Words the user asked for, checked per sound.
const USER_WORDS: Record<string, string[]> = {
  'iː': ['green', 'beach', 'leaf', 'police', 'evening'],
  'ɪ': ['sit', 'milk', 'fish', 'women', 'busy'],
  'uː': ['food', 'moon', 'school', 'blue', 'group', 'soon', 'zoo', 'true', 'soup'],
  'ʊ': ['book', 'look', 'pull', 'push', 'wolf', 'wood', 'cook', 'foot', 'bush', 'should'],
};

describe('phoneme content', () => {
  it('has 48 phonemes with unique symbols', () => {
    expect(PHONEMES).toHaveLength(48);
    expect(new Set(PHONEMES.map((p) => p.symbol)).size).toBe(48);
  });

  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ words are clean', (_s, p) => {
    for (const w of p.exampleWords) expect(w, `word ${w}`).toMatch(WORD_RE);
    expect(new Set(p.exampleWords).size, 'duplicate example words').toBe(p.exampleWords.length);
    for (const pair of p.minimalPairs) {
      expect(pair[0]).toMatch(WORD_RE);
      expect(pair[1]).toMatch(WORD_RE);
      expect(pair[0], `pair ${pair.join('/')}`).not.toBe(pair[1]);
    }
    const keys = p.minimalPairs.map((pr) => [...pr].sort().join('|'));
    expect(new Set(keys).size, 'duplicate pairs').toBe(keys.length);
  });

  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ has full content', (_s, p) => {
    const strict = FIRST_BATCH.includes(p.symbol);
    expect(p.exampleWords.length).toBeGreaterThanOrEqual(strict ? 15 : 10);
    // /ʒ/ has almost no true minimal pairs in English, so it keeps 4 near pairs.
    expect(p.minimalPairs.length).toBeGreaterThanOrEqual(strict ? 8 : p.symbol === 'ʒ' ? 4 : 5);
    expect((p.spellingPatterns ?? []).length).toBeGreaterThanOrEqual(1);
    expect((p.howTo ?? []).length).toBeGreaterThanOrEqual(2);
    expect((p.commonMistakes ?? []).length).toBeGreaterThanOrEqual(1);
    expect(p.contrastWith, 'contrastWith').toBeTruthy();
    expect(p.contrastWith).not.toBe(p.symbol);
    expect(PHONEME_BY_SYMBOL[p.contrastWith as string], `contrastWith ${p.contrastWith}`).toBeDefined();
    for (const sp of p.spellingPatterns ?? []) {
      expect(sp.pattern.length).toBeGreaterThan(0);
      expect(sp.examples.length).toBeGreaterThan(0);
      for (const w of sp.examples) expect(w).toMatch(WORD_RE);
      for (const w of sp.exceptions ?? []) expect(w).toMatch(WORD_RE);
    }
  });

  it.each(Object.entries(USER_WORDS))('/%s/ keeps the words the user asked for', (symbol, words) => {
    const have = new Set(PHONEME_BY_SYMBOL[symbol].exampleWords);
    const missing = words.filter((w) => !have.has(w));
    expect(missing).toEqual([]);
  });

  it('the four first-batch sounds contrast in pairs', () => {
    expect(PHONEME_BY_SYMBOL['iː'].contrastWith).toBe('ɪ');
    expect(PHONEME_BY_SYMBOL['ɪ'].contrastWith).toBe('iː');
    expect(PHONEME_BY_SYMBOL['uː'].contrastWith).toBe('ʊ');
    expect(PHONEME_BY_SYMBOL['ʊ'].contrastWith).toBe('uː');
  });

  it('writes card text in the Cambridge US style', () => {
    const other = /\/(ɛ|ɛr|ɑ|ɝ|ɜː|ɪə|eə|ʊə)\/|\bRP\b|\bGA\b/;
    const bad = PHONEMES.flatMap((p) => {
      const text = [
        p.name, p.description, p.mouthHint,
        ...(p.howTo ?? []), ...(p.commonMistakes ?? []),
        ...(p.spellingPatterns ?? []).map((s) => s.note ?? ''),
      ];
      return text.filter((t) => other.test(t)).map((t) => `/${p.symbol}/: ${t}`);
    });
    expect(bad).toEqual([]);
  });

  it('does not use roof as a test word (two valid US pronunciations)', () => {
    for (const p of PHONEMES) {
      expect(p.exampleWords).not.toContain('roof');
      for (const pair of p.minimalPairs) expect(pair).not.toContain('roof');
    }
  });

  it('drops weak RP-only pairs', () => {
    const all = PHONEMES.flatMap((p) => p.minimalPairs.map((pr) => pr.join('/')));
    expect(all).not.toContain('caught/cot');
    expect(all).not.toContain('cot/caught');
  });
});

// Words the bundled CMU dictionary cannot confirm. Each entry says why. Keep
// this list short: a new entry should be a real dictionary gap, not a typo.
const CMU_ALLOWLIST: Record<string, Record<string, string>> = {
  'ə': { dater: 'rare word, not in CMU (only used as the partner of data)' },
  'ɑː': { cud: 'not in CMU (only used as the partner of cod)' },
  // US keeps /r/ before a vowel, so these RP centering diphthongs are /ɛr/,
  // /ɪr/ and /ʊr/ plus a vowel in CMU.
  'ɪə': { serious: 'CMU: ɪɹ + iəs (r before a vowel)' },
  'eə': {
    area: 'CMU: ɛɹ + iə (r before a vowel)',
    parent: 'CMU: ɛɹ + ənt (r before a vowel)',
  },
  'ʊə': {
    during: 'CMU: ʊɹ + ɪŋ (r before a vowel)',
    jury: 'CMU: ʊɹ + i (r before a vowel)',
    curious: 'CMU: ʊɹ + iəs (r before a vowel)',
    europe: 'CMU: ʊɹ + əp (r before a vowel)',
  },
  r: {
    around: 'CMU writes the first vowel as ER0, so the r is inside ɚ',
    correct: 'CMU writes the first vowel as ER0, so the r is inside ɚ',
  },
};

describe('example words against the bundled CMU dictionary', () => {
  const cmu = JSON.parse(
    readFileSync(resolve(__dirname, '../public/ipa/cmu-us.json'), 'utf8'),
  ) as Record<string, string | string[]>;
  const symbols = PHONEMES.map((p) => p.symbol);

  function hasSound(word: string, symbol: string): boolean | null {
    const entry = cmu[word];
    if (!entry) return null;
    const prons = Array.isArray(entry) ? entry : [entry];
    // CMU has no flap or glottal stop: both are American ways to say a t or d.
    if (symbol === 't̬' || symbol === 'ʔ') return prons.some((ipa) => /[td]/.test(ipa));
    return prons.some((ipa) => ipaToSymbols(ipa, symbols).some((t) => t.symbol === symbol));
  }

  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ words contain the sound', (symbol, p) => {
    const allowed = CMU_ALLOWLIST[symbol] ?? {};
    const bad: string[] = [];
    for (const w of p.exampleWords) {
      if (w in allowed) continue;
      const ok = hasSound(w, symbol);
      if (ok === null) bad.push(`${w}: not in CMU`);
      else if (!ok) bad.push(`${w}: ${[cmu[w]].flat().join(' | ')}`);
    }
    expect(bad).toEqual([]);
  });

  // A pair contrasts this sound with a neighbour, so one member has it and the
  // other does not need to.
  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ pairs have one member with the sound', (symbol, p) => {
    const allowed = CMU_ALLOWLIST[symbol] ?? {};
    const bad: string[] = [];
    for (const pair of p.minimalPairs) {
      if (pair.some((w) => w in allowed)) continue;
      const results = pair.map((w) => hasSound(w, symbol));
      if (results.includes(null)) {
        bad.push(`${pair.join('/')}: not in CMU`);
      } else if (!results.includes(true)) {
        bad.push(`${pair.join('/')}: ${pair.map((w) => [cmu[w]].flat().join(' | ')).join(' / ')}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
