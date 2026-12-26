import type { WordIpaMap } from './useWordIpa';

const WORD_RE = /[a-z]+(?:['\u2019][a-z]+)*/gi;

// Words of a sentence in order, lower case, punctuation dropped.
export function sentenceWords(sentence: string): string[] {
  return (sentence.match(WORD_RE) ?? []).map((w) => w.toLowerCase().replace(/\u2019/g, "'"));
}

// One IPA string for the whole sentence. A word still loading shows "...",
// a word with no IPA shows "?", so the line keeps one slot per word.
export function sentenceIpaText(words: string[], ipa: WordIpaMap): string {
  return words
    .map((w) => {
      const v = ipa[w];
      if (v === undefined) return '...';
      return v || '?';
    })
    .join(' ');
}
