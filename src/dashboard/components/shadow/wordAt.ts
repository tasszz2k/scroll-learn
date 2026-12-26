export interface WordSpan {
  word: string;
  start: number;
  end: number;
}

const RUN_RE = /\p{L}+(?:['\u2019]\p{L}+)*/gu;
// Only plain ASCII words: this drops Vietnamese text and IPA transcriptions.
const ENGLISH_RE = /^[a-z]{2,}(?:'[a-z]+)*$/i;

// Controls, headings and field labels are the app's own text, not text to
// learn. A control that shows a practice word opts back in with data-word-hint.
const CHROME_SELECTOR =
  '[data-word-hint], button, label, summary, select, a, h1, h2, h3, th, [role="tab"], .eyebrow, .mono';

export function isChromeText(el: Element): boolean {
  const hit = el.closest(CHROME_SELECTOR);
  return hit !== null && !hit.hasAttribute('data-word-hint');
}

export function wordAt(text: string, offset: number): WordSpan | null {
  for (const m of text.matchAll(RUN_RE)) {
    const start = m.index;
    const end = start + m[0].length;
    if (offset < start) return null;
    if (offset > end) continue;
    const word = m[0].replace(/\u2019/g, "'");
    return ENGLISH_RE.test(word) ? { word, start, end } : null;
  }
  return null;
}
