import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ipaToSymbols } from '../src/common/pronAudio/ipa';
import { PHONEMES } from '../src/dashboard/components/shadow/ipa/phonemes';
import { sentenceKey } from '../src/common/pronScorer/sentenceKey';

const LINE_RE = /^[A-Za-z][A-Za-z' ,.!?:]*[.!?]$/;

const cmu = JSON.parse(
  readFileSync(resolve(__dirname, '../public/ipa/cmu-us.json'), 'utf8'),
) as Record<string, string | string[]>;
const symbols = PHONEMES.map((p) => p.symbol);

// US has no /ɒ/: CMU writes LOT words with ɑ (hot) or ɔ (dog).
const US_MATCHES: Record<string, string[]> = { 'ɒ': ['ɒ', 'ɑː', 'ɔː'] };

// A word counts when any of its pronunciations holds the sound. Function words
// such as "to" vary a lot, so a sentence needs more than one hit.
function hasSound(word: string, symbol: string): boolean {
  const entry = cmu[word];
  if (!entry) return false;
  const prons = Array.isArray(entry) ? entry : [entry];
  const accept = US_MATCHES[symbol] ?? [symbol];
  return prons.some((ipa) => ipaToSymbols(ipa, symbols).some((t) => accept.includes(t.symbol)));
}

function wordsOf(sentence: string): string[] {
  return sentence
    .toLowerCase()
    .replace(/[^a-z' ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

describe('practice sentences', () => {
  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ has clean sentences', (_s, p) => {
    const list = p.sentences ?? [];
    expect(list.length).toBeGreaterThanOrEqual(10);
    expect(new Set(list.map(sentenceKey)).size, 'duplicate sentences').toBe(list.length);
    for (const line of list) {
      expect(line, line).toMatch(LINE_RE);
      const n = wordsOf(line).length;
      expect(n, line).toBeGreaterThanOrEqual(3);
      expect(n, line).toBeLessThanOrEqual(11);
    }
  });

  it.each(PHONEMES.map((p) => [p.symbol, p] as const))('/%s/ sentences use known words with the sound', (symbol, p) => {
    const bad: string[] = [];
    for (const line of p.sentences ?? []) {
      const words = wordsOf(line);
      const unknown = words.filter((w) => !(w in cmu));
      if (unknown.length > 0) {
        bad.push(`${line}: not in CMU: ${unknown.join(', ')}`);
        continue;
      }
      const hits = words.filter((w) => hasSound(w, symbol)).length;
      if (hits < 2) bad.push(`${line}: only ${hits} word(s) with /${symbol}/`);
    }
    expect(bad).toEqual([]);
  });

  it('has no sentence shared between two sounds', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const p of PHONEMES) {
      for (const line of p.sentences ?? []) {
        const key = sentenceKey(line);
        const other = seen.get(key);
        if (other) clashes.push(`${line}: /${other}/ and /${p.symbol}/`);
        else seen.set(key, p.symbol);
      }
    }
    expect(clashes).toEqual([]);
  });
});
