import { normalizeWord, type AudioSourceId } from '../../../../common/pronAudio/sources';
import type { TTSProviderId } from '../../../../common/types';
import type { Phoneme } from './phonemes';

export type PreloadKind = 'word' | 'sentence';

export interface PreloadItem {
  kind: PreloadKind;
  text: string;
  // Sound the item came from, for the status line.
  symbol: string;
}

export type PreloadSentenceEngine = Extract<TTSProviderId, 'elevenlabs-api' | 'kokoro-api' | 'kokoro-local'>;

export interface PreloadOptions {
  words: boolean;
  sentences: boolean;
  // 'auto' follows the learner's source order, like the word player does.
  wordSource: AudioSourceId | 'auto';
  sentenceEngine: PreloadSentenceEngine;
}

export const DEFAULT_PRELOAD_OPTIONS: PreloadOptions = {
  words: true,
  sentences: true,
  wordSource: 'auto',
  sentenceEngine: 'elevenlabs-api',
};

// Every word the lab can play for a sound: example words, both sides of each
// minimal pair, and the spelling examples. The same word under two sounds is
// listed once.
export function buildPreloadItems(phonemes: readonly Phoneme[], opts: Pick<PreloadOptions, 'words' | 'sentences'>): PreloadItem[] {
  const items: PreloadItem[] = [];
  const seen = new Set<string>();
  const add = (kind: PreloadKind, raw: string, symbol: string) => {
    const text = kind === 'word' ? normalizeWord(raw) : raw.trim();
    if (!text) return;
    const key = `${kind}|${text.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ kind, text, symbol });
  };
  for (const p of phonemes) {
    if (opts.words) {
      for (const w of p.exampleWords) add('word', w, p.symbol);
      for (const [a, b] of p.minimalPairs) {
        add('word', a, p.symbol);
        add('word', b, p.symbol);
      }
      for (const pattern of p.spellingPatterns ?? []) {
        for (const w of pattern.examples) add('word', w, p.symbol);
      }
    }
    if (opts.sentences) {
      for (const s of p.sentences ?? []) add('sentence', s, p.symbol);
    }
  }
  return items;
}

export function countSentenceChars(items: readonly PreloadItem[]): number {
  let n = 0;
  for (const it of items) if (it.kind === 'sentence') n += it.text.length;
  return n;
}
