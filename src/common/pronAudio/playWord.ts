// Play one word as a human recording when possible, else with browser TTS.
// The UI shows which source played.

import { speakWordWithIpa, type SpeakLineHandle } from '../speak';
import { playAudioBlob } from '../tts/playback';
import type { AudioCredit } from './contracts';
import { resolveWordAudio } from './resolve';
import { normalizeWord, type AudioSourceId } from './sources';

export type PlayedSource = AudioSourceId | 'tts';

export interface PlayWordOptions {
  // Force one source. Without it, the learner's earlier pick for the word wins.
  source?: PlayedSource;
  onSource?: (source: PlayedSource, credit?: AudioCredit) => void;
  // The forced source had no usable clip, so the browser voice plays instead.
  onMiss?: (source: PlayedSource) => void;
  onEnd?: () => void;
}

// Source the learner picked by hand for each word, kept for the session so
// Repeat plays the same recording.
const preferred = new Map<string, PlayedSource>();

export function playWord(rawWord: string, opts: PlayWordOptions = {}): SpeakLineHandle {
  const word = normalizeWord(rawWord);
  let stopped = false;
  let inner: SpeakLineHandle | null = null;
  if (opts.source) preferred.set(word, opts.source);
  const want = preferred.get(word);

  void (async () => {
    let resolved = null;
    try {
      if (want !== 'tts') resolved = await resolveWordAudio(word, undefined, want);
    } catch {
      resolved = null;
    }
    if (stopped) return;
    if (resolved) {
      opts.onSource?.(resolved.source, resolved.credit);
      inner = playAudioBlob(resolved.blob, {
        onEnd: opts.onEnd,
        // A clip that will not decode falls back to the browser voice.
        onError: () => {
          if (stopped) return;
          opts.onSource?.('tts');
          inner = speakWordWithIpa(word, { onEnd: opts.onEnd });
        },
      });
      return;
    }
    if (want && want !== 'tts') opts.onMiss?.(want);
    opts.onSource?.('tts');
    inner = speakWordWithIpa(word, { onEnd: opts.onEnd });
  })();

  return {
    stop: () => {
      stopped = true;
      inner?.stop();
    },
  };
}

export function cambridgeUrl(rawWord: string): string {
  return `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(normalizeWord(rawWord))}`;
}
