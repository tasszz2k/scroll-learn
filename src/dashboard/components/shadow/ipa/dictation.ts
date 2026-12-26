// Pure helpers for the "Type it" dictation exercise: the learner hears a
// practice sentence and types it into one box per letter.

export type DictationToken =
  | { kind: 'word'; text: string; letters: string[] }
  | { kind: 'punct'; text: string };

// Apostrophes stay inside a word ("isn't") so it keeps one box group, but the
// apostrophe itself is never a box: learners type "isnt" or "isn't".
const WORD_RE = /[A-Za-z0-9]+(?:['\u2019][A-Za-z0-9]+)*/g;

export function normalizeWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function extractWords(text: string): string[] {
  return text.match(WORD_RE) ?? [];
}

export function tokenizeSentence(sentence: string): DictationToken[] {
  const tokens: DictationToken[] = [];
  let last = 0;
  for (const m of sentence.matchAll(WORD_RE)) {
    const start = m.index ?? 0;
    pushPunct(tokens, sentence.slice(last, start));
    tokens.push({ kind: 'word', text: m[0], letters: normalizeWord(m[0]).split('') });
    last = start + m[0].length;
  }
  pushPunct(tokens, sentence.slice(last));
  return tokens;
}

function pushPunct(tokens: DictationToken[], gap: string) {
  const text = gap.replace(/\s+/g, '');
  if (text) tokens.push({ kind: 'punct', text });
}

export interface DictationGroup {
  lead: string;
  text: string;
  letters: string[];
  trail: string;
}

// Glues punctuation to its word so a line never wraps with a lone comma.
export function groupTokens(tokens: DictationToken[]): DictationGroup[] {
  const groups: DictationGroup[] = [];
  let lead = '';
  for (const t of tokens) {
    if (t.kind === 'word') {
      groups.push({ lead, text: t.text, letters: t.letters, trail: '' });
      lead = '';
    } else if (groups.length > 0) {
      groups[groups.length - 1].trail += t.text;
    } else {
      lead += t.text;
    }
  }
  return groups;
}

// Box editor state: one row per word, one cell per letter, and a cursor on a
// single box. Typing overwrites the cell under the cursor, so a click on any
// box lets the learner fix one letter without touching the rest.
export interface DictationBoxes {
  rows: string[][];
  word: number;
  pos: number;
}

const LETTER_RE = /^[A-Za-z0-9]$/;

export function emptyBoxes(tokens: DictationToken[]): DictationBoxes {
  const rows = tokens.flatMap((t) => (t.kind === 'word' ? [t.letters.map(() => '')] : []));
  return { rows, word: 0, pos: 0 };
}

export function boxesToWords(b: DictationBoxes): string[] {
  return b.rows.map((r) => r.join(''));
}

export function hasAnswer(b: DictationBoxes): boolean {
  return b.rows.some((r) => r.some((c) => c !== ''));
}

function withCell(b: DictationBoxes, value: string): DictationBoxes {
  const rows = b.rows.map((r) => r.slice());
  rows[b.word][b.pos] = value;
  return { ...b, rows };
}

export function setCursor(b: DictationBoxes, word: number, pos: number): DictationBoxes {
  if (!b.rows[word] || pos < 0 || pos >= b.rows[word].length) return b;
  return { ...b, word, pos };
}

// Moves by whole boxes and crosses word borders; stops at both ends.
export function moveCursor(b: DictationBoxes, delta: number): DictationBoxes {
  if (b.rows.length === 0) return b;
  let flat = delta;
  for (let w = 0; w < b.word; w++) flat += b.rows[w].length;
  flat += b.pos;
  const total = b.rows.reduce((n, r) => n + r.length, 0);
  flat = Math.max(0, Math.min(total - 1, flat));
  for (let w = 0; w < b.rows.length; w++) {
    if (flat < b.rows[w].length) return { ...b, word: w, pos: flat };
    flat -= b.rows[w].length;
  }
  return b;
}

export function typeChar(b: DictationBoxes, ch: string): DictationBoxes {
  if (b.rows.length === 0 || !LETTER_RE.test(ch)) return b;
  const next = withCell(b, ch.toLowerCase());
  const last = next.rows[next.word].length - 1;
  if (next.pos < last) return { ...next, pos: next.pos + 1 };
  if (next.word < next.rows.length - 1) return { ...next, word: next.word + 1, pos: 0 };
  return next;
}

// Same as most crossword editors: a filled box is cleared in place, an empty
// one steps back and clears the box before it.
export function backspace(b: DictationBoxes): DictationBoxes {
  if (b.rows.length === 0) return b;
  if (b.rows[b.word][b.pos] !== '') return withCell(b, '');
  const back = moveCursor(b, -1);
  if (back.word === b.word && back.pos === b.pos) return b;
  return withCell(back, '');
}

export function deleteAt(b: DictationBoxes): DictationBoxes {
  return b.rows.length === 0 ? b : withCell(b, '');
}

// Space skips the rest of the word. At the first box it does nothing, so the
// space after an automatic jump to the next word does not skip it.
function skipWord(b: DictationBoxes): DictationBoxes {
  if (b.pos === 0 || b.word >= b.rows.length - 1) return b;
  return { ...b, word: b.word + 1, pos: 0 };
}

// Paste, IME and fast typing all arrive as text: apply it key by key.
export function typeText(b: DictationBoxes, text: string): DictationBoxes {
  let cur = b;
  for (const ch of text) {
    cur = /\s/.test(ch) ? skipWord(cur) : typeChar(cur, ch);
  }
  return cur;
}

export interface DictationWordResult {
  expected: string;
  typed: string;
  correct: boolean;
}

export interface DictationResult {
  words: DictationWordResult[];
  // Typed words past the end of the sentence.
  extra: string[];
  correctCount: number;
  allCorrect: boolean;
}

// Exact match per word, ignoring case and punctuation. No fuzzy matching: the
// point is to hear every word, the same rule as retry practice.
export function gradeWords(sentence: string, got: string[]): DictationResult {
  const expected = extractWords(sentence);
  const words = expected.map((w, i) => {
    const t = got[i] ?? '';
    return { expected: w, typed: t, correct: normalizeWord(w) === normalizeWord(t) };
  });
  const extra = got.slice(expected.length).filter((w) => w !== '');
  const correctCount = words.filter((w) => w.correct).length;
  return {
    words,
    extra,
    correctCount,
    allCorrect: correctCount === words.length && extra.length === 0,
  };
}

export function gradeDictation(sentence: string, typed: string): DictationResult {
  return gradeWords(sentence, extractWords(typed));
}

export type DictationOutcome = 'first' | 'second' | 'missed';

export function shuffle<T>(items: readonly T[], rand: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
