import { useCallback, useState } from 'react';
import type { Phoneme } from './phonemes';
import { findPairWord } from './pairs';
import SentenceEnginePicker from './SentenceEnginePicker';
import SpeakAttempt from './SpeakAttempt';
import { useSentenceVoice } from './useSentenceVoice';
import { useWordPlayer } from './useWordPlayer';
import WordSoundNote from './WordSoundNote';

interface PronunciationCheckProps {
  phoneme: Phoneme;
  onProductionRecorded: (correct: boolean) => void;
}

type Mode = 'words' | 'sentences';

const MODE_LABEL: Record<Mode, string> = { words: 'Words', sentences: 'Sentences' };

export default function PronunciationCheck({ phoneme, onProductionRecorded }: PronunciationCheckProps) {
  const [mode, setMode] = useState<Mode>('words');
  // Rotate through the phoneme's example words or sentences so the learner
  // produces the sound in different positions. Keyed by sound and mode so a
  // switch restarts at the first item without an effect.
  const posKey = `${phoneme.symbol}:${mode}`;
  const [pos, setPos] = useState({ key: posKey, idx: 0 });
  const idx = pos.key === posKey ? pos.idx : 0;
  const player = useWordPlayer();
  const sentences = phoneme.sentences ?? [];
  const voice = useSentenceVoice(sentences);
  const isSentence = mode === 'sentences' && sentences.length > 0;
  const items = isSentence ? sentences : phoneme.exampleWords;
  const target = items[idx % Math.max(1, items.length)] ?? '';
  const pairWord = isSentence ? null : findPairWord(phoneme.minimalPairs, target);

  const handleNext = useCallback(() => {
    setPos({ key: posKey, idx: (idx + 1) % Math.max(1, items.length) });
  }, [posKey, idx, items.length]);

  const { play: playVoice, stop: stopVoice } = voice;
  const playSentence = useCallback((rate: number) => {
    playVoice(target, rate);
  }, [playVoice, target]);

  function switchMode(next: Mode) {
    stopVoice();
    player.stop();
    setMode(next);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {sentences.length > 0 && (
        <div role="group" aria-label="Practice with" style={{ display: 'flex', gap: 6 }}>
          {(['words', 'sentences'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => switchMode(m)}
              className={mode === m ? 'btn btn-clay' : 'btn btn-ghost'}
              style={{ padding: '4px 12px', fontSize: 12 }}
            >
              {MODE_LABEL[m]}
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
              /{phoneme.symbol}/
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 8 }}>
          <button
            type="button"
            onClick={() => (isSentence ? playSentence(0.9) : player.play(target))}
            className="btn btn-ghost"
            style={{ padding: '4px 10px', fontSize: 12 }}
          >
            Listen
          </button>
          {isSentence && (
            <button
              type="button"
              onClick={() => playSentence(0.6)}
              className="btn btn-ghost"
              style={{ padding: '4px 10px', fontSize: 12 }}
            >
              Slow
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
