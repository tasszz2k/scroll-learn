// Precomputed phone targets for the curated words. Dashboard pages only,
// never a content script (same rule as pronAudio/cmu.ts).

import { PRONUNCIADA_VERSION } from './pinned';
import { sentenceKey } from './sentenceKey';

export interface WordTarget {
  bare: object;
  carrier: object;
}

interface TargetsFile {
  version: number;
  scorerVersion?: string;
  pronunciada?: string;
  carrier: string;
  words: Record<string, WordTarget>;
}

// Targets built for another scorer version can score wrongly, so a mismatch
// disables local scoring and the UI falls back to browser speech recognition.
export function targetsMatchScorer(file: { scorerVersion?: unknown }, version: string): boolean {
  return typeof file.scorerVersion === 'string' && file.scorerVersion === version;
}

let cached: Promise<TargetsFile> | null = null;

export function loadTargets(): Promise<TargetsFile> {
  if (!cached) {
    const promise = (async () => {
      const res = await fetch(chrome.runtime.getURL('ipa/pron-targets-en.json'));
      if (!res.ok) throw new Error(`pron targets ${res.status}`);
      return (await res.json()) as TargetsFile;
    })();
    // A failed fetch must not stick, or the feature stays dead until reload.
    promise.catch(() => {
      if (cached === promise) cached = null;
    });
    cached = promise;
  }
  return cached;
}

export async function getWordTargets(word: string): Promise<WordTarget | null> {
  const file = await loadTargets();
  if (!targetsMatchScorer(file, PRONUNCIADA_VERSION)) return null;
  const key = word.trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(file.words, key) ? file.words[key] : null;
}

interface SentenceTargetsFile {
  version: number;
  scorerVersion?: string;
  sentences: Record<string, object>;
}

let sentencesCached: Promise<SentenceTargetsFile> | null = null;

// Separate from the word file: about 1.6 MB that only a sentence check needs.
function loadSentenceTargets(): Promise<SentenceTargetsFile> {
  if (!sentencesCached) {
    const promise = (async () => {
      const res = await fetch(chrome.runtime.getURL('ipa/pron-targets-sentences-en.json'));
      if (!res.ok) throw new Error(`sentence targets ${res.status}`);
      return (await res.json()) as SentenceTargetsFile;
    })();
    promise.catch(() => {
      if (sentencesCached === promise) sentencesCached = null;
    });
    sentencesCached = promise;
  }
  return sentencesCached;
}

export async function getSentenceTarget(text: string): Promise<object | null> {
  const file = await loadSentenceTargets();
  if (!targetsMatchScorer(file, PRONUNCIADA_VERSION)) return null;
  const key = sentenceKey(text);
  return Object.prototype.hasOwnProperty.call(file.sentences, key) ? file.sentences[key] : null;
}
