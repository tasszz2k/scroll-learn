import { useCallback, useEffect, useRef, useState } from 'react';
import { ipaLabel } from '../../../../common/pronAudio/ipa';
import type { Phoneme } from './phonemes';
import { findPairWord } from './pairs';
import SentenceIpaLine from './SentenceIpaLine';
import SentenceEnginePicker from './SentenceEnginePicker';
import KeyHint from './KeyHint';
import { loadLabState, saveLabState } from './labMemory';
import SpeakAttempt from './SpeakAttempt';
import { useExerciseKeys } from './useExerciseKeys';
import { useSentenceVoice } from './useSentenceVoice';
import { useWordPlayer } from './useWordPlayer';
import WordSoundNote from './WordSoundNote';

interface PronunciationCheckProps {
  phoneme: Phoneme;
  onProductionRecorded: (correct: boolean) => void;
}

type Mode = 'words' | 'sentences';

const MODE_LABEL: Record<Mode, string> = { words: 'Words', sentences: 'Sentences' };

interface SavedSpeak {
  mode: Mode;
  words: number;
  sentences: number;
}

export default function PronunciationCheck({ phoneme, onProductionRecorded }: PronunciationCheckProps) {
  // Rotate through the phoneme's example words or sentences so the learner
  // produces the sound in different positions. Each mode keeps its own place.
  const memoryKey = `speak:${phoneme.symbol}`;
  const [saved, setSaved] = useState<SavedSpeak>(
    () => loadLabState<SavedSpeak>(memoryKey) ?? { mode: 'words', words: 0, sentences: 0 },
  );
  useEffect(() => {
    saveLabState(memoryKey, saved);
  }, [memoryKey, saved]);
  const mode = saved.mode;
  const idx = saved[mode];
  const player = useWordPlayer(phoneme.symbol);
  const sentences = phoneme.sentences ?? [];
  const voice = useSentenceVoice(sentences);
  const isSentence = mode === 'sentences' && sentences.length > 0;
  const items = isSentence ? sentences : phoneme.exampleWords;
  const target = items[idx % Math.max(1, items.length)] ?? '';
  const pairWord = isSentence ? null : findPairWord(phoneme.minimalPairs, target);

  const handleNext = useCallback(() => {
    setSaved((s) => ({ ...s, [mode]: (idx + 1) % Math.max(1, items.length) }));
  }, [mode, idx, items.length]);

  const { play: playVoice, stop: stopVoice } = voice;
  const playSentence = useCallback((rate: number) => {
    playVoice(target, rate);
  }, [playVoice, target]);

  function switchMode(next: Mode) {
    stopVoice();
    player.stop();
    setSaved((s) => ({ ...s, mode: next }));
  }

  // Same keys as the other exercises: Up listens again, Down plays slowly,
  // Enter moves on, left and right pick Words or Sentences. Space records (see
  // SpeakAttempt).
  const rootRef = useRef<HTMLDivElement | null>(null);
  const hasSentences = sentences.length > 0;
  useExerciseKeys(rootRef, {
    arrowup: () => (isSentence ? playSentence(0.9) : player.play(target)),
    arrowdown: isSentence ? () => playSentence(0.6) : undefined,
    enter: handleNext,
    arrowleft: hasSentences ? () => switchMode('words') : undefined,
    arrowright: hasSentences ? () => switchMode('sentences') : undefined,
  });

  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {sentences.length > 0 && (
        <div role="group" aria-label="Practice with" style={{ display: 'flex', gap: 6 }}>
          {(['words', 'sentences'] as const).map((m, mi) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
              className={mode === m ? 'btn btn-clay' : 'btn btn-ghost'}
              style={{ padding: '4px 12px', fontSize: 12 }}
            >
              {MODE_LABEL[m]}<KeyHint>{mi === 0 ? '\u2190' : '\u2192'}</KeyHint>
            </button>
          ))}
        </div>
      )}

      <div>
        <div className="eyebrow" style={{ marginBottom: 6 }}>
          {isSentence ? 'Say this sentence' : 'Say this word'}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 14, flexWrap: 'wrap' }}>
          <div
            className="serif"
            style={{ fontSize: isSentence ? 22 : 30, lineHeight: isSentence ? 1.3 : 1, color: 'var(--ink)' }}
          >
            {target}
          </div>
          {!isSentence && (
            <div className="mono" style={{ fontSize: 13, color: 'var(--ink-3)' }}>
              /{ipaLabel(phoneme.symbol)}/
            </div>
          )}
        </div>
        {isSentence && <SentenceIpaLine sentence={target} />}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <button
            type="button"
            onClick={() => (isSentence ? playSentence(0.9) : player.play(target))}
            className="btn btn-ghost"
            style={{ padding: '4px 10px', fontSize: 12 }}
          >
            Listen<KeyHint>{'\u2191'}</KeyHint>
          </button>
          {isSentence && (
            <button
              type="button"
              onClick={() => playSentence(0.6)}
              className="btn btn-ghost"
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              Slow<KeyHint>{'\u2193'}</KeyHint>
            </button>
          )}
          {items.length > 1 && (
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>
              {(idx % items.length) + 1} / {items.length}
            </span>
          )}
          <button
            type="button"
            onClick={handleNext}
            className="btn btn-clay"
            style={{
              padding: '6px 14px',
              fontSize: 13,
              fontWeight: 600,
              marginLeft: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {isSentence ? 'Next sentence' : 'Next word'}
            <span aria-hidden="true">&rarr;</span>
            <KeyHint>Enter</KeyHint>
          </button>
        </div>
        {isSentence && (
          <div style={{ marginTop: 8 }}>
            <SentenceEnginePicker voice={voice} total={sentences.length} />
          </div>
        )}
        {!isSentence && <WordSoundNote player={player} word={target} />}
        <div style={{ fontSize: 12, color: 'var(--ink-4)', marginTop: 6 }}>{phoneme.mouthHint}</div>
      </div>

      <SpeakAttempt
        target={target}
        pairWord={pairWord}
        targetSymbol={phoneme.symbol}
        contrastSymbol={phoneme.contrastWith ?? null}
        sentence={isSentence}
        resetKey={`${phoneme.symbol}:${mode}:${idx}`}
        onFirstResult={isSentence ? undefined : onProductionRecorded}
      />

      <div style={{ fontSize: 11, color: 'var(--ink-4)' }}>
        {isSentence
          ? 'Sentences are free practice. They do not change your production stats.'
          : 'Only the first attempt on each word counts toward production stats. Retries are free practice.'}
      </div>
    </div>
  );
}
