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
  // Try this source first. Unlike `source`, it is not reported as a miss.
  prefer?: PlayedSource;
  onSource?: (source: PlayedSource, credit?: AudioCredit) => void;
  // The forced source had no usable clip, so another voice plays instead.
  onMiss?: (source: PlayedSource) => void;
  onEnd?: () => void;
  // Playback speed, 1 is normal.
  rate?: number;
}

// Source the learner picked by hand for each word, kept for the session so
// Repeat plays the same recording.
const preferred = new Map<string, PlayedSource>();

export function playWord(rawWord: string, opts: PlayWordOptions = {}): SpeakLineHandle {
  const word = normalizeWord(rawWord);
  let stopped = false;
  let inner: SpeakLineHandle | null = null;
  if (opts.source) preferred.set(word, opts.source);
  const picked = preferred.get(word);
  // A newer preference replaces an older pick for this word.
  const want = opts.source ?? (opts.prefer && opts.prefer !== picked ? undefined : picked);
  const soft = want ? undefined : opts.prefer;

  void (async () => {
    let resolved = null;
    try {
      const first = want ?? soft;
      if (first !== 'tts') {
        resolved = await resolveWordAudio(word, undefined, first);
        if (!resolved && first) resolved = await resolveWordAudio(word, undefined, undefined, first);
      }
    } catch {
      resolved = null;
    }
    if (stopped) return;
    if (want && want !== 'tts' && resolved?.source !== want) opts.onMiss?.(want);
    if (resolved) {
      opts.onSource?.(resolved.source, resolved.credit);
      inner = playAudioBlob(resolved.blob, {
        rate: opts.rate,
        onEnd: opts.onEnd,
        // A clip that will not decode falls back to the browser voice.
        onError: () => {
          if (stopped) return;
          opts.onSource?.('tts');
          inner = speakWordWithIpa(word, { rate: opts.rate, onEnd: opts.onEnd });
        },
      });
      return;
    }
    opts.onSource?.('tts');
    inner = speakWordWithIpa(word, { rate: opts.rate, onEnd: opts.onEnd });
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
