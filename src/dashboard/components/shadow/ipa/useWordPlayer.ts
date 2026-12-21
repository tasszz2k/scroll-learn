import { useCallback, useEffect, useRef, useState } from 'react';
import type { SpeakLineHandle } from '../../../../common/speak';
import type { AudioCredit } from '../../../../common/pronAudio/contracts';
import { playWord, type PlayedSource } from '../../../../common/pronAudio/playWord';

export interface WordPlayer {
  play: (word: string, source?: PlayedSource) => void;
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

export function useWordPlayer(): WordPlayer {
  const [word, setWord] = useState<string | null>(null);
  const [source, setSource] = useState<PlayedSource | null>(null);
  const [credit, setCredit] = useState<AudioCredit | null>(null);
  const [missed, setMissed] = useState<PlayedSource | null>(null);
  const handleRef = useRef<SpeakLineHandle | null>(null);

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
  }, []);

  const play = useCallback(
    (next: string, forced?: PlayedSource) => {
      stop();
      setWord(next);
      setSource(null);
      setCredit(null);
      setMissed(null);
      handleRef.current = playWord(next, {
        source: forced,
        onMiss: setMissed,
        onSource: (s: PlayedSource, c?: AudioCredit) => {
          setSource(s);
          setCredit(c ?? null);
        },
      });
    },
    [stop],
  );

  const choose = useCallback(
    (picked: PlayedSource) => {
      if (word) play(word, picked);
    },
    [word, play],
  );

  useEffect(() => stop, [stop]);

  return { play, stop, word, source, credit, missed, choose };
}
