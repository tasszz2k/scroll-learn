// Writes scripts/data/pron-words.json: every single English word the IPA lab
// can ask the learner to say (example words, minimal pair members, spelling
// pattern examples and exceptions), lowercased, deduped and sorted.
// Also writes scripts/data/pron-sentences.json: every practice sentence of the
// Speak tab, as written, deduped and sorted.
//
// Run: node scripts/export-pron-words.mjs
//
// phonemes.ts is TypeScript with extensionless imports, so we bundle it with
// esbuild (already installed by Vite) into a temp ESM file and import that.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url));
const ENTRY = resolve(HERE, '../src/dashboard/components/shadow/ipa/phonemes.ts');
const TARGET = resolve(HERE, 'data/pron-words.json');
const SENTENCES_TARGET = resolve(HERE, 'data/pron-sentences.json');

const tmp = mkdtempSync(join(tmpdir(), 'pron-words-'));
try {
  const outfile = join(tmp, 'phonemes.mjs');
  await build({
    entryPoints: [ENTRY],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile,
    logLevel: 'error',
  });
  const { PHONEMES } = await import(pathToFileURL(outfile).href);

  const words = new Set();
  const sentences = new Set();
  const add = (raw) => {
    const w = String(raw).trim().toLowerCase();
    // Phrases and hyphenated forms cannot be a single scoring target.
    if (/^[a-z']+$/.test(w)) words.add(w);
  };

  for (const p of PHONEMES) {
    (p.sentences ?? []).forEach((line) => sentences.add(line.trim()));
    p.exampleWords.forEach(add);
    for (const pair of p.minimalPairs) pair.forEach(add);
    for (const pat of p.spellingPatterns ?? []) {
      pat.examples.forEach(add);
      (pat.exceptions ?? []).forEach(add);
    }
  }

  const sorted = [...words].sort();
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, JSON.stringify(sorted, null, 0) + '\n');
  console.log(`Wrote ${sorted.length} words to ${TARGET}`);

  const sortedSentences = [...sentences].sort();
  writeFileSync(SENTENCES_TARGET, JSON.stringify(sortedSentences, null, 0) + '\n');
  console.log(`Wrote ${sortedSentences.length} sentences to ${SENTENCES_TARGET}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
