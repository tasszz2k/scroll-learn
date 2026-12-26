import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeakLineHandle } from '../../../../common/speak';
import type { AudioCredit } from '../../../../common/pronAudio/contracts';
import { playWord, type PlayedSource } from '../../../../common/pronAudio/playWord';
import { getSoundSource, saveSoundSource } from './soundSourceMemory';

export interface WordPlayer {
  play: (word: string, source?: PlayedSource) => void;
  // Play words one after another. Any other play() or stop() ends the run.
  playEach: (words: readonly string[], delayMs: number) => void;
  playSlow: (word: string) => void;
  stop: () => void;
  // Word and source of the clip that played last (null until it resolves).
  word: string | null;
  source: PlayedSource | null;
  // Author and license of the clip, when its source asks for attribution.
  credit: AudioCredit | null;
  // Source the learner picked that had no clip for this word.
  missed: PlayedSource | null;
  // Play the current word again from a source the learner picked.
  choose: (source: PlayedSource) => void;
}

// Same speed as the Slow button for practice sentences.
const SLOW_RATE = 0.6;

// `sound` is the IPA symbol in practice. The source the learner picks is
// remembered for that sound.
export function useWordPlayer(sound?: string): WordPlayer {
  // A ref, so a delayed play() reads the sound of the question now on screen.
  const soundRef = useRef(sound);
  useEffect(() => { soundRef.current = sound; }, [sound]);
  const [word, setWord] = useState<string | null>(null);
  const [source, setSource] = useState<PlayedSource | null>(null);
  const [credit, setCredit] = useState<AudioCredit | null>(null);
  const [missed, setMissed] = useState<PlayedSource | null>(null);
  const handleRef = useRef<SpeakLineHandle | null>(null);

  // A stopped clip can still report its end, so each run checks its own id.
  const runRef = useRef(0);
  const timerRef = useRef<number | undefined>(undefined);

  const stop = useCallback(() => {
    runRef.current += 1;
    window.clearTimeout(timerRef.current);
    handleRef.current?.stop();
    handleRef.current = null;
  }, []);

  const start = useCallback(
    (next: string, forced?: PlayedSource, onEnd?: () => void, rate?: number) => {
      stop();
      const current = soundRef.current;
      if (current && forced) saveSoundSource(current, forced);
      setWord(next);
      setSource(null);
      setCredit(null);
      setMissed(null);
      handleRef.current = playWord(next, {
        source: forced,
        prefer: current ? getSoundSource(current) : undefined,
        onMiss: setMissed,
        onEnd,
        rate,
        onSource: (s: PlayedSource, c?: AudioCredit) => {
          setSource(s);
          setCredit(c ?? null);
        },
      });
    },
    [stop],
  );

  const play = useCallback((next: string, forced?: PlayedSource) => start(next, forced), [start]);

  const playSlow = useCallback((next: string) => start(next, undefined, undefined, SLOW_RATE), [start]);

  const playEach = useCallback(
    (words: readonly string[], delayMs: number) => {
      stop();
      const step = (i: number) => {
        if (i >= words.length) return;
        const run = runRef.current;
        timerRef.current = window.setTimeout(() => {
          if (run !== runRef.current) return;
          // start() calls stop(), so the id to wait for is the next one.
          const mine = runRef.current + 1;
          start(words[i], undefined, () => {
            if (mine === runRef.current) step(i + 1);
          });
        }, delayMs);
      };
      step(0);
    },
    [start, stop],
  );

  const choose = useCallback(
    (picked: PlayedSource) => {
      if (word) play(word, picked);
    },
    [word, play],
  );

  useEffect(() => stop, [stop]);

  return { play, playSlow, playEach, stop, word, source, credit, missed, choose };
}
