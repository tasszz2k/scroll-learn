import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sentenceKey } from '../src/common/pronScorer/sentenceKey';
import { MODEL_BASE_URL, MODEL_REVISION, PRONUNCIADA_VERSION } from '../src/common/pronScorer/pinned';

// These fail when the npm package, the pinned model and the generated targets
// stop matching, which would make the on-device scorer grade with the wrong
// data. Run them after any manual engine bump.

const root = resolve(__dirname, '..');
const read = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

interface TargetsFile {
  version: number;
  scorerVersion: string;
  carrier: string;
  words: Record<string, { bare: TargetLike; carrier: TargetLike }>;
}
interface TargetLike {
  format: string;
  version: number;
  words: { syllables: { phones: { ipa: string }[] }[] }[];
}

describe('pronunciada pins', () => {
  const pkg = read('package.json');
  const targets = read('public/ipa/pron-targets-en.json') as TargetsFile;

  it('keeps the npm dependency exact and equal to the pinned version', () => {
    expect(pkg.dependencies.pronunciada).toMatch(/^\d+\.\d+\.\d+$/);
    expect(PRONUNCIADA_VERSION).toBe(pkg.dependencies.pronunciada);
  });

  it('pins the model to a full commit revision', () => {
    expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    expect(MODEL_BASE_URL).toContain(MODEL_REVISION);
    expect(MODEL_BASE_URL.endsWith('/')).toBe(true);
  });

  it('generates targets for the pinned scorer version', () => {
    expect(targets.version).toBe(1);
    expect(targets.scorerVersion).toBe(PRONUNCIADA_VERSION);
  });

  it('has a usable bare and carrier target for every word', () => {
    const entries = Object.entries(targets.words);
    expect(entries.length).toBeGreaterThan(500);
    for (const [word, t] of entries) {
      for (const target of [t.bare, t.carrier]) {
        expect(target.format, word).toBe('pronunciada-target');
        const phones = target.words.flatMap((w) => w.syllables.flatMap((s) => s.phones));
        expect(phones.length, word).toBeGreaterThan(0);
      }
    }
  });

  it('has a usable target for every practice sentence', () => {
    const file = read('public/ipa/pron-targets-sentences-en.json') as {
      version: number;
      scorerVersion: string;
      sentences: Record<string, TargetLike>;
    };
    expect(file.version).toBe(1);
    expect(file.scorerVersion).toBe(PRONUNCIADA_VERSION);
    const lines: string[] = read('scripts/data/pron-sentences.json');
    expect(lines.length).toBeGreaterThanOrEqual(440);
    const missing = lines.filter((line) => !(sentenceKey(line) in file.sentences));
    expect(missing).toEqual([]);
    for (const [key, target] of Object.entries(file.sentences)) {
      expect(target.format, key).toBe('pronunciada-target');
      expect(target.words.length, key).toBeGreaterThan(1);
    }
  });

  it('covers every word of the IPA lab word list', () => {
    const words: string[] = read('scripts/data/pron-words.json');
    const missing = words.filter((w) => !(w in targets.words));
    expect(missing).toEqual([]);
  });
});
