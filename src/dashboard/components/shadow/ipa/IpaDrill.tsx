import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ipaLabel } from '../../../../common/pronAudio/ipa';
import { getIpaCustomWords } from '../../../../common/storage';
import type { IpaCustomWord } from '../../../../common/types';
import { PHONEMES, PHONEME_BY_SYMBOL, type Phoneme } from './phonemes';
import KeyHint from './KeyHint';
import { loadLabState, saveLabState } from './labMemory';
import { listMissedWords } from './missedWords';
import { formatIpa, useWordIpa } from './useWordIpa';
import { useExerciseKeys } from './useExerciseKeys';
import { playSavedAnswerSound } from '../../../playSavedAnswerSound';
import { useIpaProgress } from './useIpaProgress';
import { useWordPlayer } from './useWordPlayer';
import WordIpaLine from './WordIpaLine';
import WordSoundNote from './WordSoundNote';

interface IpaDrillProps {
  // When set, the drill scopes itself to a single phoneme until cleared. Used
  // by the deep-link path from the player IPA chips.
  focusPhoneme?: string | null;
  onClearFocus?: () => void;
}

type ActiveQuestion =
  | {
      kind: 'pair';
      // The phoneme being tested.
      phoneme: Phoneme;
      // The minimal pair currently in play.
      pair: [string, string];
      // 0 or 1 -- which member of the pair was actually spoken.
      spokenIdx: number;
    }
  | {
      // A word the learner saved in the word checker: "which sound is it?".
      kind: 'sort';
      phoneme: Phoneme;
      word: string;
      // Two sound symbols in display order; phoneme.symbol is the right one.
      options: [string, string];
    };

// Share of questions that use a saved word when one exists for the sound.
const SORT_PROBABILITY = 0.3;
// Pause before each replayed word; the first one lets the wrong sound finish.
const REPLAY_GAP_MS = 600;
const MISSED_COLLAPSED = 10;

function spokenWord(q: ActiveQuestion): string {
  return q.kind === 'pair' ? q.pair[q.spokenIdx] : q.word;
}

// Pick a random minimal pair from the phoneme. Falls back to ['',''] if the
// phoneme has none -- shouldn't happen for the curated list but defensive.
function pickPair(phoneme: Phoneme): [string, string] {
  if (phoneme.minimalPairs.length === 0) return [phoneme.exampleWords[0] ?? '?', '?'];
  const idx = Math.floor(Math.random() * phoneme.minimalPairs.length);
  return phoneme.minimalPairs[idx];
}

interface SessionState {
  attempts: number;
  correct: number;
  // Per-phoneme attempts in this session (separate from the persisted total).
  perPhoneme: Record<string, { correct: number; total: number }>;
}

const EMPTY_SESSION: SessionState = { attempts: 0, correct: 0, perPhoneme: {} };

type Feedback = null | { correct: boolean; spoken: string };

interface SavedDrill {
  session: SessionState;
  // The sound is stored by symbol, so a restore reads the current sound data.
  question: (ActiveQuestion extends infer Q ? (Q extends ActiveQuestion ? Omit<Q, 'phoneme'> & { symbol: string } : never) : never) | null;
  feedback: Feedback;
}

function restoreQuestion(saved: SavedDrill['question']): ActiveQuestion | null {
  if (!saved) return null;
  const { symbol, ...rest } = saved;
  const phoneme = PHONEME_BY_SYMBOL[symbol];
  return phoneme ? ({ ...rest, phoneme } as ActiveQuestion) : null;
}

// Remounts per focus, so each sound restores and saves only its own drill.
export default function IpaDrill(props: IpaDrillProps) {
  return <Drill key={props.focusPhoneme ?? '*'} {...props} />;
}

function Drill({ focusPhoneme, onClearFocus }: IpaDrillProps) {
  const memoryKey = `listen:${focusPhoneme ?? '*'}`;
  const [saved] = useState(() => loadLabState<SavedDrill>(memoryKey));
  const { progress, recordAnswer, getWeakPhonemes, pickWeightedPhoneme } = useIpaProgress();
  const [showAllMissed, setShowAllMissed] = useState(false);
  const missed = useMemo(() => listMissedWords(progress, focusPhoneme ?? undefined), [progress, focusPhoneme]);
  const shownMissed = showAllMissed ? missed : missed.slice(0, MISSED_COLLAPSED);
  // Only real words have an IPA; a which-sound choice is already a symbol.
  const missedIpa = useWordIpa(
    shownMissed.flatMap((r) => (r.picked.startsWith('/') ? [r.word] : [r.word, r.picked.toLowerCase()])),
  );
  const [active, setActive] = useState<ActiveQuestion | null>(() => restoreQuestion(saved?.question ?? null));
  const [feedback, setFeedback] = useState<Feedback>(saved?.feedback ?? null);
  const [session, setSession] = useState<SessionState>(saved?.session ?? EMPTY_SESSION);
  useEffect(() => {
    if (!active) return;
    const { phoneme, ...rest } = active;
    saveLabState(memoryKey, { session, question: { ...rest, symbol: phoneme.symbol }, feedback } satisfies SavedDrill);
  }, [memoryKey, session, active, feedback]);
  const [customWords, setCustomWords] = useState<IpaCustomWord[]>([]);
  const player = useWordPlayer(active?.phoneme.symbol);
  const playRef = useRef(player.play);
  useEffect(() => { playRef.current = player.play; }, [player.play]);
  const customRef = useRef<IpaCustomWord[]>([]);
  useEffect(() => { customRef.current = customWords; }, [customWords]);
  useEffect(() => {
    let cancelled = false;
    void getIpaCustomWords()
      .then((w) => { if (!cancelled) setCustomWords(w); })
      .catch(() => { /* the drill works without saved words */ });
    return () => { cancelled = true; };
  }, []);

  // Candidate phonemes: scoped to the focusPhoneme when set, otherwise all
  // phonemes that have at least one minimal pair (effectively every entry).
  const candidates = useMemo(() => {
    if (focusPhoneme) return [focusPhoneme];
    return PHONEMES.filter(p => p.minimalPairs.length > 0).map(p => p.symbol);
  }, [focusPhoneme]);

  // Stable refs for picker functions (they're stable from useIpaProgress but
  // declaring them as deps would still re-fire effects unnecessarily).
  const pickRef = useRef(pickWeightedPhoneme);
  useEffect(() => { pickRef.current = pickWeightedPhoneme; }, [pickWeightedPhoneme]);

  const startNext = useCallback(() => {
    const symbol = pickRef.current(candidates) ?? candidates[0];
    if (!symbol) {
      setActive(null);
      return;
    }
    const phoneme = PHONEME_BY_SYMBOL[symbol];
    if (!phoneme) {
      setActive(null);
      return;
    }
    const saved = customRef.current.filter((w) => w.symbol === symbol);
    let next: ActiveQuestion;
    if (saved.length > 0 && phoneme.contrastWith && Math.random() < SORT_PROBABILITY) {
      const word = saved[Math.floor(Math.random() * saved.length)].word;
      const options: [string, string] =
        Math.random() < 0.5 ? [symbol, phoneme.contrastWith] : [phoneme.contrastWith, symbol];
      next = { kind: 'sort', phoneme, word, options };
    } else {
      const pair = pickPair(phoneme);
      const spokenIdx = Math.random() < 0.5 ? 0 : 1;
      next = { kind: 'pair', phoneme, pair, spokenIdx };
    }
    setActive(next);
    setFeedback(null);
    // Speak after a tick so the UI mounts the question first.
    window.setTimeout(() => {
      playRef.current(spokenWord(next));
    }, 60);
  }, [candidates]);

  // Ask a question on mount. A restored one only plays again if unanswered.
  const restoredRef = useRef(active);
  useEffect(() => {
    const restored = restoredRef.current;
    if (restored) {
      if (!saved?.feedback) window.setTimeout(() => playRef.current(spokenWord(restored)), 60);
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot drill bootstrap
    startNext();
  }, [startNext, saved]);

  function repeat() {
    if (!active) return;
    player.play(spokenWord(active));
  }

  function repeatSlow() {
    if (!active) return;
    player.playSlow(spokenWord(active));
  }

  function answer(idx: number) {
    if (!active || feedback) return;
    const correct =
      active.kind === 'pair'
        ? idx === active.spokenIdx
        : active.options[idx] === active.phoneme.symbol;
    const phonemeSym = active.phoneme.symbol;
    recordAnswer(phonemeSym, correct, {
      word: spokenWord(active),
      picked: active.kind === 'pair' ? active.pair[idx] : `/${active.options[idx]}/`,
    });
    playSavedAnswerSound(correct);
    if (!correct) player.playEach(active.kind === 'pair' ? active.pair : [active.word], REPLAY_GAP_MS);
    setFeedback({ correct, spoken: spokenWord(active) });
    setSession(prev => {
      const slot = prev.perPhoneme[phonemeSym] ?? { correct: 0, total: 0 };
      return {
        attempts: prev.attempts + 1,
        correct: prev.correct + (correct ? 1 : 0),
        perPhoneme: {
          ...prev.perPhoneme,
          [phonemeSym]: {
            correct: slot.correct + (correct ? 1 : 0),
            total: slot.total + 1,
          },
        },
      };
    });
  }

  // After the answer the choice keys replay that word, so the learner can
  // compare the pair without the mouse. "Which sound?" choices are not words.
  function choose(idx: number) {
    if (!feedback) answer(idx);
    else if (active?.kind === 'pair') player.play(active.pair[idx]);
  }

  const canNext = feedback != null || session.attempts > 0;
  const rootRef = useRef<HTMLDivElement | null>(null);
  useExerciseKeys(
    rootRef,
    {
      '1': () => choose(0),
      '2': () => choose(1),
      arrowleft: () => choose(0),
      arrowright: () => choose(1),
      arrowup: repeat,
      arrowdown: repeatSlow,
      // Space repeats before an answer and moves on after it.
      ' ': feedback != null ? startNext : repeat,
      enter: canNext ? startNext : undefined,
    },
    !!active,
  );

  const options: string[] = active
    ? active.kind === 'pair'
      ? active.pair
      : active.options.map((sym) => `/${ipaLabel(sym)}/`)
    : [];
  const accuracy = session.attempts > 0 ? Math.round((session.correct / session.attempts) * 100) : 0;
  const soundAnswers = active ? (progress[active.phoneme.symbol]?.total ?? 0) : 0;
  const weak = getWeakPhonemes(5);

  return (
    <div ref={rootRef} className="card-flat" style={{ padding: 24, background: 'var(--card)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div className="eyebrow">Minimal-pair drill</div>
          {focusPhoneme && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>
              Focused on <strong style={{ color: 'var(--clay)' }}>/{ipaLabel(focusPhoneme)}/</strong>
              {onClearFocus && (
                <button
                  type="button"
                  onClick={onClearFocus}
                  className="btn btn-ghost"
                  style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11 }}
                >
                  All sounds
                </button>
              )}
            </div>
          )}
        </div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>
          {session.attempts > 0
            ? `${session.correct}/${session.attempts} (${accuracy}%) THIS SESSION`
            : active?.kind === 'sort'
              ? 'PICK THE SOUND YOU HEAR'
              : 'PICK WHICH WORD YOU HEAR'}
          {soundAnswers > 0 && (
            <span style={{ marginLeft: 12, color: 'var(--ink-4)' }}>
              {soundAnswers} ANSWERS FOR THIS SOUND
            </span>
          )}
        </div>
      </div>

      {active ? (
        <>
          <div style={{ display: 'flex', gap: 12, marginBottom: 14 }}>
            {options.map((label, idx) => {
              const isRight = active.kind === 'pair' ? idx === active.spokenIdx : active.options[idx] === active.phoneme.symbol;
              const isAnswer = feedback != null && isRight;
              const isWrong = feedback != null && !feedback.correct && !isRight;
              return (
                <button data-word-hint
                  key={`${label}-${idx}`}
                  type="button"
                  disabled={feedback != null}
                  onClick={() => answer(idx)}
                  className="btn btn-clay"
                  style={{
                    flex: 1,
                    padding: '18px 12px',
                    fontSize: 18,
                    background: isAnswer
                      ? 'var(--ok-bg, #e8f5e9)'
                      : isWrong
                        ? 'var(--err-bg, #ffebee)'
                        : undefined,
                    border: isAnswer
                      ? '1px solid var(--ok, #2e7d32)'
                      : isWrong
                        ? '1px solid var(--err, #c62828)'
                        : undefined,
                    color: feedback != null ? 'var(--ink)' : undefined,
                  }}
                >
                  <span className="mono" style={{ fontSize: 12, opacity: 0.6, marginRight: 10 }}>{idx + 1} {idx === 0 ? '\u2190' : '\u2192'}</span>
                  {label}
                </button>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" onClick={repeat} className="btn btn-ghost" style={{ fontSize: 12 }}>
              Repeat<KeyHint>{'\u2191'}</KeyHint>
            </button>
            <button type="button" onClick={repeatSlow} className="btn btn-ghost" style={{ fontSize: 12 }}>
              Slow<KeyHint>{'\u2193'}</KeyHint>
            </button>
            <button
              type="button"
              onClick={startNext}
              className="btn btn-dark"
              style={{ fontSize: 12 }}
              disabled={!canNext}
            >
              Next →<KeyHint>Enter</KeyHint>
            </button>
            <span style={{ flex: 1 }} />
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>
              {active.kind === 'sort' ? 'My word' : 'Target'}: /{ipaLabel(active.phoneme.symbol)}/ · {active.phoneme.name}
            </span>
          </div>

          <WordSoundNote player={player} word={feedback && player.word ? player.word : spokenWord(active)} hideCheck={feedback == null} />

          {feedback && (
            <div
              style={{
                marginTop: 14,
                padding: '10px 12px',
                background: feedback.correct ? 'var(--ok-bg, #e8f5e9)' : 'var(--err-bg, #ffebee)',
                border: '1px solid ' + (feedback.correct ? 'var(--ok, #2e7d32)' : 'var(--err, #c62828)'),
                borderRadius: 6,
                fontSize: 13,
                color: 'var(--ink)',
              }}
            >
              {feedback.correct
                ? `Correct. The word was "${feedback.spoken}".`
                : active.kind === 'sort'
                  ? `Not quite. "${feedback.spoken}" has /${ipaLabel(active.phoneme.symbol)}/.`
                  : `Not quite. The word was "${feedback.spoken}". Listen to /${ipaLabel(active.phoneme.symbol)}/ vs the contrast and try again.`}
              <WordIpaLine words={active.kind === 'pair' ? active.pair : [active.word]} onPlay={(w) => player.play(w)} />
              {active.kind === 'pair' && (
                <div style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-2)' }}>
                  Listen again:<KeyHint>1</KeyHint> {active.pair[0]}<KeyHint>2</KeyHint> {active.pair[1]}
                </div>
              )}
              <div style={{ marginTop: 6, fontSize: 12, color: 'var(--ink-2)' }}>
                {active.phoneme.mouthHint}
              </div>
            </div>
          )}
        </>
      ) : (
        <div style={{ color: 'var(--ink-3)', fontSize: 14 }}>Loading…</div>
      )}

      {weak.length > 0 && (
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--rule)' }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Your weakest sounds</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {weak.map(sym => (
              <span
                key={sym}
                className="mono"
                style={{
                  padding: '2px 8px',
                  fontSize: 12,
                  background: 'var(--paper-2, #f0eada)',
                  border: '1px solid var(--rule)',
                  borderRadius: 999,
                  color: 'var(--clay-deep, #b1502d)',
                }}
                title={PHONEME_BY_SYMBOL[sym]?.name}
              >
                /{ipaLabel(sym)}/
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 6 }}>
            These will be over-represented in the drill until accuracy climbs.
          </div>
        </div>
      )}

      {missed.length > 0 && (
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--rule)' }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>Your missed words ({missed.length})</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {shownMissed.map((r) => {
              const pickedIsSound = r.picked.startsWith('/');
              return (
                <div
                  key={`${r.symbol}|${r.word}|${r.picked}`}
                  style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 8, fontSize: 13 }}
                >
                  <button data-word-hint
                    type="button"
                    onClick={() => player.play(r.word)}
                    className="btn btn-ghost"
                    style={{ padding: '0 6px', fontSize: 13, fontWeight: 700 }}
                    title={`Hear "${r.word}"`}
                  >
                    {r.word}
                  </button>
                  <span className="mono" style={{ color: 'var(--ink-2)' }}>{formatIpa(missedIpa[r.word])}</span>
                  <span style={{ color: 'var(--ink-3)' }}>you picked</span>
                  {pickedIsSound ? (
                    <span className="mono" style={{ color: 'var(--err, #c62828)' }}>/{ipaLabel(r.picked.slice(1, -1))}/</span>
                  ) : (
                    <>
                      <button data-word-hint
                        type="button"
                        onClick={() => player.play(r.picked)}
                        className="btn btn-ghost"
                        style={{ padding: '0 6px', fontSize: 13, color: 'var(--err, #c62828)' }}
                        title={`Hear "${r.picked}"`}
                      >
                        {r.picked}
                      </button>
                      <span className="mono" style={{ color: 'var(--ink-2)' }}>{formatIpa(missedIpa[r.picked.toLowerCase()])}</span>
                    </>
                  )}
                  <span className="mono" style={{ color: 'var(--clay-deep, #b1502d)', fontWeight: 600 }}>{r.count}x</span>
                  {!focusPhoneme && (
                    <span className="mono" style={{ color: 'var(--ink-4)', fontSize: 11 }}>/{ipaLabel(r.symbol)}/</span>
                  )}
                </div>
              );
            })}
          </div>
          {missed.length > MISSED_COLLAPSED && (
            <button
              type="button"
              onClick={() => setShowAllMissed((v) => !v)}
              className="btn btn-ghost"
              style={{ marginTop: 8, padding: '4px 12px', fontSize: 12 }}
            >
              {showAllMissed ? 'Show less' : `Show all ${missed.length}`}
            </button>
          )}
          <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 6 }}>
            A word leaves this list after you get it right twice in a row.
          </div>
        </div>
      )}
    </div>
  );
}
