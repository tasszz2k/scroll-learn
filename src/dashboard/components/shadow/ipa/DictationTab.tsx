import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties } from 'react';
import {
  backspace,
  boxesToWords,
  deleteAt,
  emptyBoxes,
  gradeWords,
  groupTokens,
  hasAnswer,
  moveCursor,
  normalizeWord,
  setCursor,
  shuffle,
  tokenizeSentence,
  typeText,
  type DictationBoxes,
  type DictationOutcome,
  type DictationResult,
} from './dictation';
import type { Phoneme } from './phonemes';
import KeyHint from './KeyHint';
import { loadLabState, saveLabState } from './labMemory';
import SpeakAttempt from './SpeakAttempt';
import SentenceEnginePicker from './SentenceEnginePicker';
import { useSentenceVoice } from './useSentenceVoice';
import { playSavedAnswerSound } from '../../../playSavedAnswerSound';

interface DictationTabProps {
  phoneme: Phoneme;
  // Called once per sentence with true when it was right on the first try.
  onSentenceDone?: (correctFirstTry: boolean) => void;
  // Called with the first spoken attempt on a checked sentence.
  onSentenceSpoken?: (pass: boolean) => void;
}

type Phase = 'answering' | 'retry' | 'done';

interface Round {
  sentence: string;
  outcome: DictationOutcome;
}

interface SavedRound {
  order: string[];
  idx: number;
  edit: DictationBoxes | null;
  attempt: number;
  phase: Phase;
  checked: DictationResult | null;
  results: Round[];
  // The current sentence already counted as spoken, so a reopen cannot count it twice.
  spoken?: boolean;
}

// A saved round is dropped when the sentence set changed under it.
function loadRound(key: string, sentences: string[]): SavedRound | undefined {
  const saved = loadLabState<SavedRound>(key);
  if (!saved || saved.order?.length !== sentences.length) return undefined;
  return saved.order.every((s) => sentences.includes(s)) ? saved : undefined;
}

const TIP_KEY = 'scroll-learn:ipa-dictation-tip-dismissed';
const NORMAL_RATE = 0.9;
const SLOW_RATE = 0.6;
const REPEAT_GAP_MS = 1000;

function loadTipOpen(): boolean {
  try {
    return localStorage.getItem(TIP_KEY) !== '1';
  } catch {
    return true;
  }
}

const OK = 'var(--ok, #2e7d32)';
const BAD = 'var(--bad, #c62828)';

// Keyframes live here because inline styles cannot hold them. Motion is off
// for learners who ask for less of it.
const BOX_CSS = `
.sl-dict-box { transition: transform .12s ease, border-color .12s ease, box-shadow .12s ease; cursor: pointer; }
.sl-dict-box:hover { border-color: var(--clay, #b1502d); }
@media (prefers-reduced-motion: no-preference) {
  .sl-dict-caret { transform: translateY(-3px); animation: sl-dict-pulse 1.1s ease-in-out infinite; }
  .sl-dict-pop { animation: sl-dict-pop .14s ease-out; }
}
@keyframes sl-dict-pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(177, 80, 45, 0.45); }
  50% { box-shadow: 0 0 0 4px rgba(177, 80, 45, 0); }
}
@keyframes sl-dict-pop {
  from { transform: scale(0.6); opacity: 0.4; }
  to { transform: scale(1); opacity: 1; }
}
`;

function boxStyle(state: 'empty' | 'filled' | 'caret' | 'bad'): CSSProperties {
  return {
    width: 26,
    height: 36,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    fontSize: 20,
    fontWeight: 600,
    textTransform: 'uppercase',
    background: state === 'bad' ? 'var(--bad-bg, #fdecea)' : 'var(--card)',
    color: state === 'bad' ? BAD : 'var(--ink)',
    border: `1px solid ${state === 'bad' ? BAD : 'var(--rule)'}`,
    borderBottom: `3px solid ${state === 'caret' ? 'var(--clay, #b1502d)' : state === 'bad' ? BAD : 'var(--rule)'}`,
  };
}

export default function DictationTab({ phoneme, onSentenceDone, onSentenceSpoken }: DictationTabProps) {
  const sentences = useMemo(() => phoneme.sentences ?? [], [phoneme.sentences]);
  const voice = useSentenceVoice(sentences);

  const memoryKey = `dictation:${phoneme.symbol}`;
  const [saved] = useState(() => loadRound(memoryKey, sentences));
  const [order, setOrder] = useState(() => saved?.order ?? shuffle(sentences));
  const [idx, setIdx] = useState(saved?.idx ?? 0);
  const [edit, setEdit] = useState<DictationBoxes | null>(saved?.edit ?? null);
  const [attempt, setAttempt] = useState(saved?.attempt ?? 0);
  const [phase, setPhase] = useState<Phase>(saved?.phase ?? 'answering');
  const [checked, setChecked] = useState<DictationResult | null>(saved?.checked ?? null);
  const [results, setResults] = useState<Round[]>(saved?.results ?? []);
  const [spoken, setSpoken] = useState(saved?.spoken ?? false);
  const [hint, setHint] = useState(false);
  const [tipOpen, setTipOpen] = useState(loadTipOpen);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const restartRef = useRef<HTMLButtonElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const total = order.length;
  const finished = idx >= total;
  const sentence = order[idx] ?? '';
  const tokens = useMemo(() => tokenizeSentence(sentence), [sentence]);
  const groups = useMemo(() => groupTokens(tokens), [tokens]);

  // Replays are timed from the end of the first play. The token drops a queued
  // repeat when the learner moves on, replays or leaves.
  const pending = useRef<{ token: number; timer: number | null }>({ token: 0, timer: null });
  const playRef = useRef(voice.play);
  useEffect(() => {
    playRef.current = voice.play;
  }, [voice.play]);

  const cancelPending = useCallback(() => {
    const p = pending.current;
    p.token++;
    if (p.timer != null) window.clearTimeout(p.timer);
    p.timer = null;
  }, []);

  const playTwice = useCallback((text: string) => {
    cancelPending();
    const token = pending.current.token;
    playRef.current(text, NORMAL_RATE, () => {
      if (pending.current.token !== token) return;
      pending.current.timer = window.setTimeout(() => {
        if (pending.current.token !== token) return;
        playRef.current(text, NORMAL_RATE);
      }, REPEAT_GAP_MS);
    });
  }, [cancelPending]);

  const playOnce = useCallback((rate: number) => {
    cancelPending();
    playRef.current(sentence, rate);
  }, [cancelPending, sentence]);

  useEffect(() => {
    if (finished || !sentence) return undefined;
    playTwice(sentence);
    return cancelPending;
  }, [finished, sentence, playTwice, cancelPending]);

  useEffect(() => {
    saveLabState(memoryKey, { order, idx, edit, attempt, phase, checked, results, spoken } satisfies SavedRound);
  }, [memoryKey, order, idx, edit, attempt, phase, checked, results, spoken]);

  useEffect(() => {
    // Keep focus on a key-driven target: the input while typing, the restart
    // button on the results screen. A checked sentence drops the focus, because
    // the Space key of the speaking check does not act inside a text field.
    if (finished) restartRef.current?.focus({ preventScroll: true });
    else if (phase === 'done') inputRef.current?.blur();
    else inputRef.current?.focus({ preventScroll: true });
  }, [idx, phase, finished]);

  const wordCount = groups.length;
  // `edit` is reset with every sentence change; the length check only guards
  // against a stale value for one render.
  const boxes = edit && edit.rows.length === wordCount ? edit : emptyBoxes(tokens);
  const boxWords = boxesToWords(boxes);

  function wrongWord(i: number): boolean {
    const w = checked?.words[i];
    return phase === 'retry' && !!w && !w.correct && normalizeWord(boxWords[i]) === normalizeWord(w.typed);
  }

  function update(fn: (b: DictationBoxes) => DictationBoxes) {
    if (phase === 'done') return;
    setEdit((prev) => fn(prev && prev.rows.length === wordCount ? prev : emptyBoxes(tokens)));
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const text = e.target.value;
    update((b) => typeText(b, text));
  }

  function focusBox(w: number, li: number) {
    update((b) => setCursor(b, w, li));
    inputRef.current?.focus({ preventScroll: true });
  }

  function finish(outcome: DictationOutcome) {
    setPhase('done');
    setResults((prev) => [...prev, { sentence, outcome }]);
    onSentenceDone?.(outcome === 'first');
  }

  function check() {
    if (phase === 'done' || !hasAnswer(boxes)) return;
    const r = gradeWords(sentence, boxWords);
    setChecked(r);
    playSavedAnswerSound(r.allCorrect);
    if (r.allCorrect) {
      finish(attempt === 0 ? 'first' : 'second');
    } else if (attempt === 0) {
      setAttempt(1);
      setPhase('retry');
    } else {
      finish('missed');
    }
  }

  function next() {
    voice.stop();
    cancelPending();
    setIdx((i) => i + 1);
    setSpoken(false);
    setEdit(null);
    setAttempt(0);
    setPhase('answering');
    setChecked(null);
  }

  function restart() {
    setOrder(shuffle(sentences));
    setIdx(0);
    setEdit(null);
    setAttempt(0);
    setPhase('answering');
    setChecked(null);
    setResults([]);
    setSpoken(false);
  }

  function handleKeyDown(e: KeyboardEvent, onInput: boolean) {
    if (e.isComposing) return;
    // Same keys as the other exercises. Alt+H and Alt+T are extras that no
    // other exercise has. Editing keys only act while the answer box has
    // focus, so a focused button keeps its own arrow and Backspace behaviour.
    if (onInput && !e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'Backspace' || e.key === 'Delete' || e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      if (e.key === 'Backspace') update(backspace);
      else if (e.key === 'Delete') update(deleteAt);
      else update((b) => moveCursor(b, e.key === 'ArrowLeft' ? -1 : 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      playOnce(NORMAL_RATE);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      playOnce(SLOW_RATE);
    } else if (e.altKey && e.code === 'KeyH') {
      e.preventDefault();
      setHint((v) => !v);
    } else if (e.altKey && e.code === 'KeyT') {
      e.preventDefault();
      dismissTip();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (phase === 'done') next();
      else check();
    }
  }

  function dismissTip() {
    setTipOpen(false);
    try {
      localStorage.setItem(TIP_KEY, '1');
    } catch { /* storage blocked: the tip returns next time */ }
  }

  // Window level, not on the input: after a click on Replay or Slow the input
  // loses focus, and the arrow keys would scroll the page behind the lab.
  const keyHandlerRef = useRef<(e: KeyboardEvent, onInput: boolean) => void>(handleKeyDown);
  useEffect(() => {
    keyHandlerRef.current = handleKeyDown;
  });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (finished || e.repeat) return;
      const target = e.target;
      const onInput = target === inputRef.current;
      if (!onInput && target instanceof HTMLElement) {
        // Another field keeps its own keys, and a focused button keeps Enter.
        if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
        if (e.key === 'Enter' && target.tagName === 'BUTTON') return;
      }
      // Same rule as useExerciseKeys: inside a modal only its own exercise reacts.
      const modal = document.querySelector('[role="dialog"][aria-modal="true"]');
      if (modal && !(rootRef.current && modal.contains(rootRef.current))) return;
      keyHandlerRef.current(e, onInput);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [finished]);

  if (sentences.length === 0) {
    return <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>No practice sentences for this sound yet.</div>;
  }

  if (finished) {
    const count = (o: DictationOutcome) => results.filter((r) => r.outcome === o).length;
    const missed = results.filter((r) => r.outcome === 'missed');
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="eyebrow">Set complete</div>
        <div className="serif" style={{ fontSize: 24, color: 'var(--ink)' }}>
          {count('first') + count('second')} of {total} correct
        </div>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--ink-2)' }}>
          <span>First try: <strong>{count('first')}</strong></span>
          <span>On the retry: <strong>{count('second')}</strong></span>
          <span>Missed: <strong>{count('missed')}</strong></span>
        </div>
        {missed.length > 0 && (
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Review these</div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {missed.map((r) => (
                <li key={r.sentence} className="serif" style={{ fontSize: 16, color: 'var(--ink)' }}>
                  {r.sentence}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <button ref={restartRef} type="button" onClick={restart} className="btn btn-clay" style={{ padding: '6px 14px', fontSize: 13 }}>
            Practice again<KeyHint>Enter</KeyHint>
          </button>
        </div>
      </div>
    );
  }

  const lastOutcome = results[results.length - 1]?.outcome;
  const pct = total > 0 ? Math.round((results.length / total) * 100) : 0;
  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <style>{BOX_CSS}</style>
      {tipOpen && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 8,
            padding: '8px 10px',
            border: '1px dashed var(--rule)',
            borderRadius: 6,
            fontSize: 12,
            color: 'var(--ink-3)',
          }}
        >
          <div style={{ flex: 1 }}>
            <strong>Tip:</strong> {phoneme.mouthHint}
          </div>
          <button
            type="button"
            onClick={dismissTip}
            aria-label="Close tip"
            className="btn btn-ghost"
            style={{ padding: '0 6px', fontSize: 14, lineHeight: 1 }}
          >
            &times;<KeyHint>Alt+T</KeyHint>
          </button>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>
          {idx + 1} / {total}
        </span>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={results.length}
          style={{ flex: 1, height: 6, background: 'var(--rule)', borderRadius: 3, overflow: 'hidden' }}
        >
          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--clay, #b1502d)' }} />
        </div>
      </div>

      <div>
        <div className="serif" style={{ fontSize: 20, color: 'var(--ink)', textAlign: 'center' }}>
          Listen and type what you hear
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', textAlign: 'center', marginTop: 4 }}>
          Each sentence plays twice. You get one retry if your first answer is wrong.
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
        <button type="button" onClick={() => playOnce(NORMAL_RATE)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }}>
          Replay<KeyHint>{'\u2191'}</KeyHint>
        </button>
        <button type="button" onClick={() => playOnce(SLOW_RATE)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }}>
          Slow<KeyHint>{'\u2193'}</KeyHint>
        </button>
        <button
          type="button"
          aria-pressed={hint}
          onClick={() => setHint((v) => !v)}
          className={hint ? 'btn btn-clay' : 'btn btn-ghost'}
          style={{ padding: '4px 10px', fontSize: 12 }}
        >
          First letters<KeyHint>Alt+H</KeyHint>
        </button>
      </div>

      <SentenceEnginePicker voice={voice} total={sentences.length} />

      <div
        onClick={() => {
          if (phase !== 'done') inputRef.current?.focus({ preventScroll: true });
        }}
        style={{
          minHeight: 110,
          padding: '16px 12px',
          background: 'var(--paper-2, #f0eada)',
          border: '1px solid var(--rule)',
          borderRadius: 8,
          cursor: 'text',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {phase === 'done' && checked ? (
          <div
            className="serif"
            style={{ fontSize: 22, lineHeight: 1.5, textAlign: 'center', color: checked.allCorrect ? OK : 'var(--ink)' }}
          >
            {groups.map((g, i) => {
              const w = checked.words[i];
              return (
                <span key={i}>
                  {g.lead}
                  {w.correct ? (
                    <span style={{ color: OK }}>{g.text}</span>
                  ) : (
                    <>
                      {w.typed && (
                        <s style={{ color: BAD, marginRight: 4 }}>{w.typed}</s>
                      )}
                      <strong style={{ color: OK }}>{g.text}</strong>
                    </>
                  )}
                  {g.trail}{' '}
                </span>
              );
            })}
            {checked.extra.map((x, i) => (
              <s key={`x${i}`} style={{ color: BAD, marginRight: 6 }}>{x}</s>
            ))}
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', justifyContent: 'center' }}>
            {groups.map((g, w) => {
              const bad = wrongWord(w);
              return (
                <span key={w} style={{ display: 'inline-flex', alignItems: 'flex-end', gap: 3 }}>
                  {g.lead && <span style={{ fontSize: 20, color: 'var(--ink-3)' }}>{g.lead}</span>}
                  {g.letters.map((letter, li) => {
                    const ch = boxes.rows[w][li];
                    const isCaret = boxes.word === w && boxes.pos === li;
                    const state = isCaret ? 'caret' : bad ? 'bad' : ch ? 'filled' : 'empty';
                    return (
                      <span
                        key={`${li}:${ch}`}
                        className={`sl-dict-box${isCaret ? ' sl-dict-caret' : ''}${ch ? ' sl-dict-pop' : ''}`}
                        style={boxStyle(state)}
                        onMouseDown={(ev) => ev.preventDefault()}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          focusBox(w, li);
                        }}
                      >
                        {ch || (hint && li === 0 ? <span style={{ opacity: 0.3 }}>{letter}</span> : '')}
                      </span>
                    );
                  })}
                  {g.trail && <span style={{ fontSize: 20, color: 'var(--ink-3)' }}>{g.trail}</span>}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <input
        ref={inputRef}
        value=""
        onChange={handleChange}
        readOnly={phase === 'done'}
        aria-label="Type the sentence you hear"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1, pointerEvents: 'none' }}
      />

      <div role="status" style={{ minHeight: 20, fontSize: 13, textAlign: 'center' }}>
        {phase === 'retry' && (
          <span style={{ color: BAD }}>Not quite. Fix the red words, then check again.</span>
        )}
        {phase === 'done' && lastOutcome === 'first' && <span style={{ color: OK }}>Correct.</span>}
        {phase === 'done' && lastOutcome === 'second' && <span style={{ color: OK }}>Correct on the retry.</span>}
        {phase === 'done' && lastOutcome === 'missed' && (
          <span style={{ color: BAD }}>Not this time. Your answer is struck out, the right word is in green.</span>
        )}
      </div>

      {phase === 'done' && (
        <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 12 }}>
          <div className="eyebrow" style={{ marginBottom: 8 }}>Now say it (optional)</div>
          <SpeakAttempt
            target={sentence}
            targetSymbol={phoneme.symbol}
            contrastSymbol={phoneme.contrastWith ?? null}
            sentence
            resetKey={`${phoneme.symbol}:type:${idx}`}
            onFirstResult={(pass) => {
              if (spoken) return;
              setSpoken(true);
              onSentenceSpoken?.(pass);
            }}
          />
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        {phase === 'done' ? (
          <button type="button" onClick={next} className="btn btn-clay" style={{ padding: '6px 14px', fontSize: 13, fontWeight: 600 }}>
            {idx + 1 >= total ? 'See results' : 'Next sentence'} <span aria-hidden="true">&rarr;</span>
            <KeyHint>Enter</KeyHint>
          </button>
        ) : (
          <button
            type="button"
            onClick={check}
            disabled={!hasAnswer(boxes)}
            className="btn btn-clay"
            style={{ padding: '6px 14px', fontSize: 13, fontWeight: 600 }}
          >
            Check answer<KeyHint>Enter</KeyHint>
          </button>
        )}
      </div>
    </div>
  );
}
