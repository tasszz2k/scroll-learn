// Pure helpers for the Spelling tab.

export interface WordSegment {
  text: string;
  hit: boolean;
}

// Content patterns are short letter groups ('oo', 'ue', 'u_e'). Some carry
// notes after a space or bracket, so keep only the first token.
export function cleanPattern(pattern: string): string {
  return pattern.trim().toLowerCase().split(/[\s(,/;]/)[0];
}

// Split a word into segments so the letters of one spelling pattern can be
// highlighted. A split pattern like 'u_e' matches vowel + one consonant +
// vowel, and highlights only the two vowels. No match: one plain segment.
export function highlightPattern(word: string, rawPattern: string): WordSegment[] {
  const w = word.toLowerCase();
  const pattern = cleanPattern(rawPattern);
  if (!w) return [];
  if (!pattern) return [{ text: w, hit: false }];

  if (pattern.includes('_')) {
    const [head, tail] = pattern.split('_');
    if (!head || !tail) return [{ text: w, hit: false }];
    const re = new RegExp(`(${head})([^aeiou])(${tail})(?=[^a-z]|$)`);
    const m = re.exec(w);
    if (!m) return [{ text: w, hit: false }];
    const start = m.index;
    const out: WordSegment[] = [];
    if (start > 0) out.push({ text: w.slice(0, start), hit: false });
    out.push({ text: m[1], hit: true });
    out.push({ text: m[2], hit: false });
    out.push({ text: m[3], hit: true });
    const rest = w.slice(start + m[0].length);
    if (rest) out.push({ text: rest, hit: false });
    return out;
  }

  const idx = w.indexOf(pattern);
  if (idx === -1) return [{ text: w, hit: false }];
  const out: WordSegment[] = [];
  if (idx > 0) out.push({ text: w.slice(0, idx), hit: false });
  out.push({ text: pattern, hit: true });
  const rest = w.slice(idx + pattern.length);
  if (rest) out.push({ text: rest, hit: false });
  return out;
}

// One question for the "which sound?" mini quiz: a word from this sound or
// from its contrast sound. Pure so tests can fix the random source.
export interface SpellingQuestion {
  word: string;
  // Symbol of the sound the word really has.
  answer: string;
}

export function pickSpellingQuestion(
  own: { symbol: string; words: string[] },
  contrast: { symbol: string; words: string[] },
  random: () => number = Math.random,
): SpellingQuestion | null {
  const useOwn = random() < 0.5;
  const side = useOwn ? own : contrast;
  const other = useOwn ? contrast : own;
  const pool = side.words.filter((w) => !other.words.includes(w));
  if (pool.length === 0) return null;
  const word = pool[Math.floor(random() * pool.length)];
  return { word, answer: side.symbol };
}
