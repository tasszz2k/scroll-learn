// Builds public/ipa/cmu-us.json from the pinned CMU Pronouncing Dictionary.
//
// Source: https://github.com/cmusphinx/cmudict
// Pinned commit: 74790861f652b15e4ac49015a90074ad62a27690
// File: cmudict.dict (copy kept in scripts/data/, license in cmudict.LICENSE)
//
// Run: node scripts/build-cmu-ipa.mjs
//
// Output shape: word -> IPA string, or word -> [main, variant, variant] when
// the dictionary has more than one distinct pronunciation (max 3 strings).
// IPA has no slashes. The symbols are chosen so normalizeIpa() in
// src/common/pronAudio/ipa.ts maps them into the 44 symbols of phonemes.ts.
//
// One deliberate deviation: CMU writes the NEAR and POOR vowels as IY R and
// UW R (here, poor) but ordinary dictionaries write /ɪr/ and /ʊr/. We emit
// the dictionary form, so the sound sorts into the same group as beer.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = resolve(HERE, 'data/cmudict.dict');
const TARGET = resolve(HERE, '../public/ipa/cmu-us.json');

const MAX_VARIANTS = 2;

const VOWELS = {
  AA: 'ɑ',
  AE: 'æ',
  AO: 'ɔ',
  AW: 'aʊ',
  AY: 'aɪ',
  EH: 'ɛ',
  EY: 'eɪ',
  IH: 'ɪ',
  IY: 'i',
  OW: 'oʊ',
  OY: 'ɔɪ',
  UH: 'ʊ',
  UW: 'u',
};

const CONSONANTS = {
  B: 'b',
  CH: 'tʃ',
  D: 'd',
  DH: 'ð',
  F: 'f',
  G: 'ɡ',
  HH: 'h',
  JH: 'dʒ',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  NG: 'ŋ',
  P: 'p',
  R: 'ɹ',
  S: 's',
  SH: 'ʃ',
  T: 't',
  TH: 'θ',
  V: 'v',
  W: 'w',
  Y: 'j',
  Z: 'z',
  ZH: 'ʒ',
};

// Two-consonant onsets that English allows inside a word.
const TWO_ONSETS = new Set([
  'pɹ', 'pl', 'pj', 'bɹ', 'bl', 'bj', 'tɹ', 'tw', 'tj', 'dɹ', 'dw', 'dj',
  'kɹ', 'kl', 'kw', 'kj', 'ɡɹ', 'ɡl', 'ɡw', 'ɡj', 'fɹ', 'fl', 'fj', 'vj',
  'θɹ', 'θw', 'ʃɹ', 'ʃw', 'ʃl', 'ʃm', 'ʃn', 'hj', 'mj', 'nj',
  'sp', 'st', 'sk', 'sf', 'sm', 'sn', 'sl', 'sw',
]);
const THREE_ONSETS = new Set(['spɹ', 'spl', 'spj', 'stɹ', 'stj', 'skɹ', 'skw', 'skl', 'skj']);

// Phones are whole IPA units, so an affricate such as dʒ counts as one.
function isLegalOnset(phones) {
  if (phones.length === 0) return true;
  if (phones.length === 1) return phones[0] !== 'ŋ';
  const key = phones.join('');
  if (phones.length === 2) return TWO_ONSETS.has(key);
  if (phones.length === 3) return THREE_ONSETS.has(key);
  return false;
}

// Turns "AH0" into { base: 'AH', stress: 0 } or a consonant with stress null.
function parsePhone(token) {
  const m = /^([A-Z]+)([012])?$/.exec(token);
  if (!m) return null;
  const base = m[1];
  if (m[2] !== undefined) {
    const stress = Number(m[2]);
    let ipa;
    if (base === 'AH') ipa = stress === 0 ? 'ə' : 'ʌ';
    else if (base === 'ER') ipa = stress === 0 ? 'ɚ' : 'ɝ';
    else ipa = VOWELS[base];
    if (!ipa) return null;
    return { vowel: true, ipa, stress };
  }
  const ipa = CONSONANTS[base];
  if (!ipa) return null;
  return { vowel: false, ipa, stress: null };
}

// Returns IPA with stress marks placed before the onset of the stressed
// syllable (maximal onset principle), or null for an unknown phone.
export function arpabetToIpa(arpabet) {
  const phones = [];
  for (const token of arpabet.trim().split(/\s+/)) {
    if (!token) continue;
    const p = parsePhone(token);
    if (!p) return null;
    phones.push(p);
  }
  if (phones.length === 0) return null;

  phones.forEach((p, i) => {
    if (!p.vowel) return;
    const next = phones[i + 1];
    const afterNext = phones[i + 2];
    if (!next || next.vowel || next.ipa !== 'ɹ') return;
    if (p.ipa === 'i' && p.stress > 0) p.ipa = 'ɪ';
    else if (p.ipa === 'u' && p.stress > 0 && (!afterNext || !afterNext.vowel)) p.ipa = 'ʊ';
  });

  const nuclei = [];
  phones.forEach((p, i) => {
    if (p.vowel) nuclei.push(i);
  });
  // onsetStart[k] is the index of the first phone of syllable k.
  const onsetStart = [];
  nuclei.forEach((nucleus, k) => {
    if (k === 0) {
      onsetStart.push(0);
      return;
    }
    const prev = nuclei[k - 1];
    const cluster = phones.slice(prev + 1, nucleus);
    let take = cluster.length;
    while (take > 0 && !isLegalOnset(cluster.slice(cluster.length - take).map((c) => c.ipa))) {
      take -= 1;
    }
    onsetStart.push(nucleus - take);
  });

  const marks = new Map();
  nuclei.forEach((nucleus, k) => {
    const stress = phones[nucleus].stress;
    if (stress === 1) marks.set(onsetStart[k], 'ˈ');
    else if (stress === 2) marks.set(onsetStart[k], 'ˌ');
  });

  let out = '';
  phones.forEach((p, i) => {
    const mark = marks.get(i);
    if (mark) out += mark;
    out += p.ipa;
  });
  return out;
}

const WORD_KEY_RE = /^[a-z]+(?:'[a-z]+)*$/;

export function parseDict(text) {
  const entries = new Map();
  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line || line.startsWith(';;;')) continue;
    const space = line.indexOf(' ');
    if (space < 0) continue;
    const word = line.slice(0, space).replace(/\(\d+\)$/, '');
    if (!WORD_KEY_RE.test(word)) continue;
    const ipa = arpabetToIpa(line.slice(space + 1));
    if (!ipa) continue;
    const list = entries.get(word) ?? [];
    if (!list.includes(ipa)) list.push(ipa);
    entries.set(word, list);
  }
  return entries;
}

export function buildMap(text) {
  const entries = parseDict(text);
  const out = {};
  for (const word of [...entries.keys()].sort()) {
    const list = entries.get(word).slice(0, MAX_VARIANTS + 1);
    out[word] = list.length === 1 ? list[0] : list;
  }
  return out;
}

function main() {
  const map = buildMap(readFileSync(SOURCE, 'utf8'));
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, JSON.stringify(map));
  console.log(`wrote ${Object.keys(map).length} words to ${TARGET}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
