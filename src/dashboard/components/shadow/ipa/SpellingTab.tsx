import { useMemo, useState } from 'react';
import { PHONEME_BY_SYMBOL, type Phoneme } from './phonemes';
import { cleanPattern, highlightPattern, pickSpellingQuestion, type SpellingQuestion } from './spelling';
import { useIpaProgress } from './useIpaProgress';
import { useWordPlayer } from './useWordPlayer';
import WordSoundNote from './WordSoundNote';

interface SpellingTabProps {
  phoneme: Phoneme;
}

function Highlighted({ word, pattern }: { word: string; pattern: string }) {
  return (
    <span className="serif" style={{ fontSize: 18, color: 'var(--ink)' }}>
      {highlightPattern(word, pattern).map((seg, i) => (
        <span
          key={i}
          style={seg.hit ? { color: 'var(--clay-deep, #b1502d)', fontWeight: 700, textDecoration: 'underline' } : undefined}
        >
          {seg.text}
        </span>
      ))}
    </span>
  );
}

export default function SpellingTab({ phoneme }: SpellingTabProps) {
  const patterns = useMemo(() => phoneme.spellingPatterns ?? [], [phoneme.spellingPatterns]);
  const [selected, setSelected] = useState(0);
  const player = useWordPlayer();
  const { recordAnswer } = useIpaProgress();
  const contrast = phoneme.contrastWith ? PHONEME_BY_SYMBOL[phoneme.contrastWith] : undefined;

  const [question, setQuestion] = useState<SpellingQuestion | null>(null);
  const [result, setResult] = useState<null | { picked: string; correct: boolean }>(null);

  const current = patterns[Math.min(selected, Math.max(0, patterns.length - 1))];

  function nextQuestion() {
    if (!contrast) return;
    const own = {
      symbol: phoneme.symbol,
      words: [...phoneme.exampleWords, ...patterns.flatMap((p) => p.examples)],
    };
    const other = {
      symbol: contrast.symbol,
      words: [...contrast.exampleWords, ...(contrast.spellingPatterns ?? []).flatMap((p) => p.examples)],
    };
    const q = pickSpellingQuestion(own, other);
    setQuestion(q);
    setResult(null);
    if (q) player.play(q.word);
  }

  function answer(symbol: string) {
    if (!question || result) return;
    const correct = symbol === question.answer;
    recordAnswer(phoneme.symbol, correct);
    setResult({ picked: symbol, correct });
  }

  if (patterns.length === 0) {
    return <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No spelling notes for /{phoneme.symbol}/ yet.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Ways to spell /{phoneme.symbol}/</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {patterns.map((p, i) => (
            <button
              key={`${p.pattern}-${i}`}
              type="button"
              onClick={() => setSelected(i)}
              className={i === selected ? 'btn btn-clay' : 'btn btn-ghost'}
              style={{ padding: '4px 12px', fontSize: 13 }}
            >
              {cleanPattern(p.pattern) || p.pattern}
            </button>
          ))}
        </div>
      </div>

      {current && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {current.note && <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>{current.note}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {current.examples.map((w) => (
              <div
                key={w}
                style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px', background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 6 }}
              >
                <div style={{ flex: 1 }}><Highlighted word={w} pattern={current.pattern} /></div>
                <button type="button" onClick={() => player.play(w)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }}>
                  Play
                </button>
              </div>
            ))}
          </div>
          {(current.exceptions ?? []).length > 0 && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              Same letters, other sound:{' '}
              {(current.exceptions ?? []).map((w, i) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => player.play(w)}
                  className="btn btn-ghost"
                  style={{ padding: '0 6px', fontSize: 12, marginRight: 4 }}
                  title="Play"
                >
                  {w}{i < (current.exceptions ?? []).length - 1 ? ',' : ''}
                </button>
              ))}
            </div>
          )}
          {player.word && <WordSoundNote player={player} word={player.word} />}
        </div>
      )}

      {contrast && (
        <div style={{ paddingTop: 12, borderTop: '1px solid var(--rule)' }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Which sound? /{phoneme.symbol}/ or /{contrast.symbol}/</div>
          {!question ? (
            <button type="button" onClick={nextQuestion} className="btn btn-dark" style={{ fontSize: 13 }}>
              Start quiz
            </button>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <span className="serif" style={{ fontSize: 26 }}>{question.word}</span>
                <button type="button" onClick={() => player.play(question.word)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }}>
                  Listen
                </button>
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                {[phoneme.symbol, contrast.symbol].map((sym) => {
                  const right = result && sym === question.answer;
                  const wrong = result && !result.correct && sym === result.picked;
                  return (
                    <button
                      key={sym}
                      type="button"
                      disabled={!!result}
                      onClick={() => answer(sym)}
                      className="btn btn-clay"
                      style={{
                        flex: 1,
                        padding: '14px 10px',
                        fontSize: 18,
                        background: right ? 'var(--ok-bg, #e8f5e9)' : wrong ? 'var(--err-bg, #ffebee)' : undefined,
                        border: right ? '1px solid var(--ok, #2e7d32)' : wrong ? '1px solid var(--err, #c62828)' : undefined,
                        color: result ? 'var(--ink)' : undefined,
                      }}
                    >
                      /{sym}/
                    </button>
                  );
                })}
              </div>
              {result && (
                <div style={{ fontSize: 13, color: 'var(--ink)' }}>
                  {result.correct ? 'Correct.' : `Not quite. "${question.word}" has /${question.answer}/.`}{' '}
                  <button type="button" onClick={nextQuestion} className="btn btn-dark" style={{ fontSize: 12, marginLeft: 6 }}>
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
