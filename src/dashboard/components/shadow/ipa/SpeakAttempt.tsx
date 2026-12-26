import { useCallback, useEffect, useRef, useState } from 'react';
import { parseApiKeys } from '../../../../common/gemini/keys';
import { describeMicError, startMicMonitor, type MicSession } from '../../../../common/micMonitor';
import { gradeAttempt, verdictMessage, type GradeResult, type Verdict } from '../../../../common/pronGrade';
import { getSettings } from '../../../../common/storage';
import {
  cancelRecognition,
  isRecognitionSupported,
  recognizeOnce,
  startContinuousRecognition,
  type ContinuousRecognizer,
  type RecognizeError,
} from '../../../../common/speechRecognition';
import {
  getLocalScorerStatus,
  isLocalScorerSupported,
  LocalScoreError,
  scoreSentenceLocal,
  scoreWordLocal,
  type LocalScoreErrorCode,
} from '../../../../common/pronScorer/client';
import { applyBrowserCheck, isCarrierOnly, isMissedWord, type SentenceWordScore } from '../../../../common/pronScorer/verdict';
import KeyHint from './KeyHint';
import { useExerciseKeys } from './useExerciseKeys';
import { gradeWordWithGemini } from './wordGemini';
import { playSavedAnswerSound } from '../../../playSavedAnswerSound';

interface SpeakAttemptProps {
  target: string;
  pairWord?: string | null;
  targetSymbol?: string | null;
  contrastSymbol?: string | null;
  // True when target is a whole practice sentence. It gets a longer take, and
  // the on-device check scores it without the "I say" carrier phrase.
  sentence?: boolean;
  // Change this to reset the attempt state (new word or new sound).
  resetKey: string;
  // Called once per word with the first graded attempt.
  onFirstResult?: (pass: boolean) => void;
}

type Engine = 'local' | 'browser' | 'gemini';

interface PhoneScore {
  ipa: string;
  prob: number;
}

interface Attempt {
  grade: GradeResult;
  engine: Engine;
  tip?: string;
  score?: number;
  phones?: PhoneScore[];
  words?: SentenceWordScore[];
  note?: string;
  // What the browser engine wrote down. Empty when it recognised nothing.
  transcript?: string;
  // The browser result replaced the on-device one.
  overruled?: boolean;
}

const LOCAL_FAIL_REASON: Record<LocalScoreErrorCode, string> = {
  unsupported: 'this browser cannot run the on-device check',
  'not-ready': 'the on-device model is not ready',
  'no-target': 'this word has no on-device target',
  'load-failed': 'the on-device model could not load',
  'decode-failed': 'the recording could not be read',
  'score-failed': 'the on-device check failed',
};

// Hard cap for one take, so a stuck recognizer cannot keep the mic open.
const LOCAL_MAX_MS = 5000;
const SENTENCE_MAX_MS = 15000;
const BROWSER_MAX_MS = 6500;
// A sentence has pauses between words, so it waits longer before it stops.
const SILENCE_AFTER_SPEECH_MS = 1200;
const SENTENCE_SILENCE_AFTER_SPEECH_MS = 2000;
const SILENCE_NO_SPEECH_MS = 4000;
const SPEECH_LEVEL = 0.12;
const STOP_WAIT_MS = 1500;

function phoneColor(prob: number): { bg: string; border: string } {
  if (prob >= 0.5) return { bg: 'var(--ok-bg, #e8f5e9)', border: 'var(--ok, #2e7d32)' };
  if (prob >= 0.35) return { bg: 'var(--warn-bg, #fff8e1)', border: 'var(--warn, #f9a825)' };
  return { bg: 'var(--err-bg, #ffebee)', border: 'var(--err, #c62828)' };
}

const ENGINE_LABEL: Record<Engine, string> = {
  local: 'On-device (Pronunciada)',
  gemini: 'Gemini (audio sent to Google)',
  browser: 'Browser',
};

function verdictColor(v: Verdict): { bg: string; border: string; ink: string } {
  switch (v) {
    case 'pass':
      return { bg: 'var(--ok-bg, #e8f5e9)', border: 'var(--ok, #2e7d32)', ink: 'var(--ok, #2e7d32)' };
    case 'close':
      return { bg: 'var(--warn-bg, #fff8e1)', border: 'var(--warn, #f9a825)', ink: 'var(--warn-deep, #b76d00)' };
    case 'miss':
      return { bg: 'var(--err-bg, #ffebee)', border: 'var(--err, #c62828)', ink: 'var(--err, #c62828)' };
  }
}

// The on-device check only compares sounds, so its message never says "Heard".
function localWordMessage(grade: GradeResult, target: string, pairWord?: string | null, overruled?: boolean): string {
  if (grade.verdict === 'pass') return 'Good.';
  if (overruled && !grade.heardPairWord) return `Try again. Chrome heard a different word, not "${target}".`;
  const lead = grade.verdict === 'close' ? 'Close.' : 'Try again.';
  return grade.heardPairWord && pairWord
    ? `${lead} Nearer to "${pairWord}" than "${target}".`
    : `${lead} Listen to the model and focus on the target sound.`;
}

const notice: React.CSSProperties = {
  padding: '8px 10px',
  background: 'var(--warn-bg, #fff8e1)',
  border: '1px solid var(--warn, #f9a825)',
  borderRadius: 6,
  fontSize: 12,
  color: 'var(--ink-2)',
};

export default function SpeakAttempt({
  target,
  pairWord,
  targetSymbol,
  contrastSymbol,
  sentence = false,
  resetKey,
  onFirstResult,
}: SpeakAttemptProps) {
  const [phase, setPhase] = useState<'idle' | 'starting' | 'recording' | 'grading'>('idle');
  const [downloading, setDownloading] = useState(false);
  const [level, setLevel] = useState(0);
  const [micLabel, setMicLabel] = useState<string | null>(null);
  const [partial, setPartial] = useState('');
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [phraseMode, setPhraseMode] = useState(true);
  const [engine, setEngine] = useState<Engine>('browser');
  const [needsKey, setNeedsKey] = useState(false);
  const firstDoneRef = useRef(false);
  const micRef = useRef<MicSession | null>(null);
  const listenerRef = useRef<ContinuousRecognizer | null>(null);
  const stopTakeRef = useRef<(() => void) | null>(null);
  const onFirstRef = useRef(onFirstResult);
  useEffect(() => { onFirstRef.current = onFirstResult; }, [onFirstResult]);

  const supported = isRecognitionSupported();
  const isPhrase = sentence || target.includes(' ');
  const takeMaxMs = sentence ? SENTENCE_MAX_MS : LOCAL_MAX_MS;
  const silenceAfterSpeechMs = sentence ? SENTENCE_SILENCE_AFTER_SPEECH_MS : SILENCE_AFTER_SPEECH_MS;
  const isLocal = engine === 'local';
  // The on-device scorer is tuned for the carrier phrase, so it always applies.
  const showPhraseHint = (isLocal || phraseMode) && !isPhrase;
  const canRecord = isLocal || supported;

  // Engine setting. Gemini only counts when a key exists, because without a
  // key the router would open a Gemini web tab, which is too heavy per word.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await getSettings();
        if (cancelled) return;
        const hasKey = parseApiKeys(s.geminiApiKey).length > 0;
        if (s.pronCheckEngine === 'gemini' && hasKey) setEngine('gemini');
        else if (s.pronCheckEngine === 'local' && isLocalScorerSupported()) setEngine('local');
        else setEngine('browser');
        setNeedsKey(s.pronCheckEngine === 'gemini' && !hasKey);
      } catch {
        /* keep the browser engine */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setAttempt(null);
    setMessage(null);
    setPartial('');
    setTyped('');
    firstDoneRef.current = false;
    return () => {
      // abort() first: cancelRecognition alone makes a continuous session restart.
      listenerRef.current?.abort();
      cancelRecognition();
      stopTakeRef.current?.();
      micRef.current?.stop();
      micRef.current = null;
    };
  }, [resetKey, target]);

  const record = useCallback(
    (grade: GradeResult, extra: Partial<Attempt> = {}) => {
      setAttempt({ grade, engine: 'browser', ...extra });
      playSavedAnswerSound(grade.verdict === 'pass');
      if (!firstDoneRef.current) {
        firstDoneRef.current = true;
        onFirstRef.current?.(grade.verdict === 'pass');
      }
    },
    [],
  );

  // Records until the learner presses Done or the level meter shows the phrase
  // is finished. The browser recognizer must not end the take: it stops at the
  // first pause after "I say", which loses the word.
  const recordLocalTake = useCallback(
    async (mic: MicSession, speech: { spokeAt: () => number; lastLoud: () => number }) => {
      let partial = '';
      const listener = supported
        ? startContinuousRecognition({
            lang: 'en-US',
            onPartial: (text) => {
              partial = text;
              setPartial(text);
            },
          })
        : null;
      listenerRef.current = listener;

      const startedAt = Date.now();
      const cleanups: Array<() => void> = [];
      await Promise.race([
        new Promise<void>((resolve) => {
          stopTakeRef.current = resolve;
        }),
        new Promise<void>((resolve) => {
          const id = window.setTimeout(resolve, takeMaxMs);
          cleanups.push(() => window.clearTimeout(id));
        }),
        new Promise<void>((resolve) => {
          const id = window.setInterval(() => {
            const now = Date.now();
            const spoke = speech.spokeAt() > 0;
            if (spoke && now - speech.lastLoud() > silenceAfterSpeechMs) resolve();
            else if (!spoke && now - startedAt > SILENCE_NO_SPEECH_MS) resolve();
          }, 100);
          cleanups.push(() => window.clearInterval(id));
        }),
      ]);
      cleanups.forEach((fn) => fn());
      stopTakeRef.current = null;
      const blob = await mic.stopRecording();

      let transcript = '';
      if (listener) {
        const final = await Promise.race([
          listener.stop(),
          new Promise<string>((resolve) => window.setTimeout(() => resolve(partial), STOP_WAIT_MS)),
        ]);
        listener.abort();
        listenerRef.current = null;
        transcript = (final || partial).trim();
      }
      const grade = transcript
        ? gradeAttempt({ target, pairWord, alternatives: [{ transcript, confidence: 1 }] })
        : null;
      return { blob, browser: { grade, transcript } };
    },
    [supported, target, pairWord, takeMaxMs, silenceAfterSpeechMs],
  );

  const handleRecord = useCallback(async () => {
    if (phase !== 'idle') return;
    setAttempt(null);
    setMessage(null);
    setPartial('');
    setPhase('starting');

    let spokeAt = 0;
    let lastLoud = 0;
    const onLevel = (l: number) => {
      setLevel(l);
      if (l > SPEECH_LEVEL) {
        lastLoud = Date.now();
        if (!spokeAt) spokeAt = lastLoud;
      }
    };

    let mic: MicSession;
    try {
      mic = await startMicMonitor({ onLevel, record: engine === 'gemini' || engine === 'local' });
    } catch (err) {
      setMessage(describeMicError(err).message + ' You can type the word below instead.');
      setPhase('idle');
      return;
    }
    micRef.current = mic;
    setMicLabel(mic.deviceLabel);
    setPhase('recording');

    try {
      if (engine === 'local') {
        const { blob, browser } = await recordLocalTake(mic, { spokeAt: () => spokeAt, lastLoud: () => lastLoud });
        setPhase('grading');
        const transcript = supported ? browser.transcript : undefined;
        const fallbackMessage = (reason: string) => {
          const silent = mic.peak() < 0.03;
          setMessage(
            silent
              ? `No sound reached the microphone (${mic.deviceLabel}). Check the input device and volume, then try again.`
              : `The on-device check failed (${reason}). Try again, or type the word below.`,
          );
        };
        if (!blob) {
          if (browser.grade) record(browser.grade, { transcript, note: 'Used browser check: the recording was empty' });
          else fallbackMessage('the recording was empty');
          return;
        }
        try {
          const status = await getLocalScorerStatus().catch(() => null);
          if (status && !status.downloaded) setDownloading(true);
          if (sentence) {
            const out = await scoreSentenceLocal(blob, { target });
            // The browser transcript is what the learner really said, so it
            // explains a miss better than the words the scorer matched.
            const heard = out.grade.verdict === 'pass' ? out.grade.heard : browser.grade?.heard || out.grade.heard;
            record(
              { ...out.grade, heard },
              { engine: 'local', transcript, tip: out.tip, score: Math.round(out.sentenceProb * 100), words: out.words },
            );
          } else {
            const out = await scoreWordLocal(blob, { target, pairWord });
            const grade = applyBrowserCheck(out.grade, browser.grade);
            // Sound scores describe the expected word, so they mislead when the
            // browser heard a different one.
            const overruled = grade !== out.grade;
            record(grade, {
              engine: 'local',
              transcript,
              overruled,
              tip: overruled ? undefined : out.tip,
              score: overruled ? undefined : Math.round(out.wordProb * 100),
              phones: overruled ? undefined : out.phones,
            });
          }
        } catch (err) {
          const reason = err instanceof LocalScoreError
            ? LOCAL_FAIL_REASON[err.code]
            : 'the on-device check failed';
          if (browser.grade) record(browser.grade, { transcript, note: `Used browser check: ${reason}` });
          else fallbackMessage(reason);
        }
        return;
      }

      const result = await recognizeOnce({
        lang: 'en-US',
        onPartial: setPartial,
        maxMs: sentence ? SENTENCE_MAX_MS : BROWSER_MAX_MS,
      });
      const browserGrade = gradeAttempt({ target, pairWord, alternatives: result.alternatives });

      const transcript = result.alternatives[0]?.transcript.trim() ?? '';

      // The Gemini prompt grades one word, so a sentence uses the browser result.
      if (engine === 'gemini' && sentence) {
        record(browserGrade, { transcript, note: 'The Gemini check is for single words. Used the browser check.' });
        return;
      }

      if (engine === 'gemini') {
        setPhase('grading');
        const blob = await mic.stopRecording();
        if (blob) {
          const out = await gradeWordWithGemini(blob, { target, targetSymbol, contrastSymbol, pairWord });
          if (out.ok) {
            const r = out.report;
            const verdict: Verdict = r.targetSoundOk && r.score >= 75 ? 'pass' : r.score >= 50 ? 'close' : 'miss';
            record(
              { verdict, heard: r.heard, similarity: r.score / 100, heardPairWord: !!pairWord && r.heard === pairWord.toLowerCase() },
              { engine: 'gemini', transcript, tip: r.tip, score: r.score },
            );
            return;
          }
          setMessage(`Gemini check failed (${out.error}). Used the browser result instead.`);
        }
      }
      record(browserGrade, { transcript });
    } catch (err) {
      const e = err as RecognizeError;
      const peak = mic.peak();
      if (e.code === 'permission') {
        setMessage('Speech recognition is blocked. Allow the microphone in Chrome site settings, or type the word below.');
      } else if (e.code === 'no-speech') {
        setMessage(
          peak < 0.03
            ? `No sound reached the microphone (${mic.deviceLabel}). Check the input device and volume, then try again.`
            : 'Sound reached the microphone, but no words were recognised. Say it as a short phrase, a little louder, then try again.',
        );
      } else if (e.code !== 'aborted') {
        setMessage(e.message || 'Recognition failed.');
      }
    } finally {
      mic.stop();
      micRef.current = null;
      setDownloading(false);
      setLevel(0);
      setPartial('');
      setPhase('idle');
    }
  }, [phase, engine, supported, sentence, target, pairWord, targetSymbol, contrastSymbol, record, recordLocalTake]);

  function handleTyped(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (!typed.trim()) return;
    record(gradeAttempt({ target, pairWord, alternatives: [{ transcript: typed, confidence: 1 }] }));
  }

  // Space starts a take and, for the on-device check, ends it (same as Done).
  const rootRef = useRef<HTMLDivElement | null>(null);
  useExerciseKeys(rootRef, {
    ' ': phase === 'idle' && canRecord
      ? () => void handleRecord()
      : phase === 'recording' && isLocal
        ? () => stopTakeRef.current?.()
        : undefined,
  });

  const busy = phase !== 'idle';
  const colors = attempt ? verdictColor(attempt.grade.verdict) : null;

  return (
    <div ref={rootRef} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {canRecord ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => void handleRecord()}
              disabled={busy}
              className={busy ? 'btn btn-ghost' : 'btn btn-clay'}
              style={{
                padding: '10px 18px',
                fontSize: 14,
                background: phase === 'recording' ? 'var(--err-bg, #ffebee)' : undefined,
                borderColor: phase === 'recording' ? 'var(--err, #c62828)' : undefined,
                color: phase === 'recording' ? 'var(--err, #c62828)' : undefined,
              }}
            >
              {phase === 'starting' ? 'Opening mic...' : phase === 'recording' ? 'Listening...' : phase === 'grading' ? 'Checking...' : 'Record'}
              {(phase === 'idle' || (phase === 'recording' && isLocal)) && <KeyHint>Space</KeyHint>}
            </button>
            {phase === 'recording' && isLocal && (
              <button type="button" className="btn btn-ghost" style={{ padding: '10px 14px', fontSize: 13 }} onClick={() => stopTakeRef.current?.()}>
                Done<KeyHint>Space</KeyHint>
              </button>
            )}
            {!isLocal && !isPhrase && (
              <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" checked={phraseMode} onChange={(ev) => setPhraseMode(ev.target.checked)} disabled={busy} />
                Say it in a phrase
              </label>
            )}
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>
              Engine: {ENGINE_LABEL[engine]}
            </span>
          </div>

          {sentence && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              Say the whole sentence at a normal pace. Press Done when you finish.
            </div>
          )}

          {showPhraseHint && (
            <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
              Say: <strong>"I say {target}"</strong>.{' '}
              {isLocal
                ? 'The on-device check listens for this phrase.'
                : 'Chrome hears short phrases better than one word.'}
            </div>
          )}

          {phase === 'grading' && downloading && (
            <div style={notice}>Downloading the on-device model (about 65 MB, once)...</div>
          )}

          {phase === 'recording' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span aria-hidden style={{ width: 10, height: 10, borderRadius: 999, background: 'var(--err, #c62828)' }} />
              <div
                role="progressbar"
                aria-label="Microphone level"
                aria-valuenow={Math.round(level * 100)}
                style={{ flex: 1, maxWidth: 220, height: 8, background: 'var(--rule)', borderRadius: 4, overflow: 'hidden' }}
              >
                <div style={{ width: `${Math.round(level * 100)}%`, height: '100%', background: 'var(--ok, #2e7d32)', transition: 'width 60ms linear' }} />
              </div>
              {micLabel && <span className="mono" style={{ fontSize: 10, color: 'var(--ink-4)' }}>{micLabel}</span>}
            </div>
          )}

          {phase === 'recording' && partial && (
            <div className="mono" style={{ fontSize: 12, color: 'var(--ink-3)' }}>hearing: {partial}</div>
          )}
          {needsKey && (
            <div style={notice}>Gemini grading is on in Settings, but no Gemini API key is set. Using the browser engine.</div>
          )}
        </div>
      ) : (
        <div style={notice}>
          Your browser does not expose SpeechRecognition. Use Chrome or Edge for live mic checking, or type what you would say below.
        </div>
      )}

      {message && <div style={notice}>{message}</div>}

      {(!canRecord || message) && (
        <form onSubmit={handleTyped} style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={typed}
            onChange={(ev) => setTyped(ev.target.value)}
            placeholder={sentence ? "Type the sentence you'd say" : "Type the word you'd say"}
            className="input"
            style={{ flex: 1, fontSize: 14, padding: '8px 10px' }}
          />
          <button type="submit" className="btn btn-clay" style={{ padding: '8px 14px', fontSize: 13 }} disabled={!typed.trim()}>
            Check
          </button>
        </form>
      )}

      {attempt && colors && (
        <div style={{ padding: '10px 12px', background: colors.bg, border: `1px solid ${colors.border}`, borderRadius: 6, fontSize: 13, color: 'var(--ink)' }}>
          <div style={{ color: colors.ink, fontWeight: 600 }}>{/* The on-device check has no transcript, so a pass must not claim one. */}
            {attempt.engine === 'local' && !attempt.words
              ? localWordMessage(attempt.grade, target, pairWord, attempt.overruled)
              : verdictMessage(attempt.grade, target, pairWord)}</div>
          {attempt.transcript !== undefined && (
            <div style={{ marginTop: 4 }}>
              You said: {attempt.transcript ? <strong>"{attempt.transcript}"</strong> : <span style={{ color: 'var(--ink-3)' }}>no words recognised</span>}
              {attempt.transcript && !attempt.words && isCarrierOnly(attempt.transcript) && (
                <span style={{ color: 'var(--ink-3)' }}> (Chrome missed the last word)</span>
              )}
            </div>
          )}
          {attempt.tip && <div style={{ marginTop: 4, color: 'var(--ink-2)' }}>{attempt.tip}</div>}
          {attempt.words && attempt.words.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }} aria-label="Score for each word">
              {attempt.words.map((w, i) => {
                const c = phoneColor(w.prob);
                const missed = isMissedWord(w);
                return (
                  <span
                    key={`${w.text}-${i}`}
                    title={w.omitted ? 'not heard' : `${Math.round(w.prob * 100)}%`}
                    style={{
                      padding: '2px 8px',
                      fontSize: 13,
                      background: c.bg,
                      border: `1px solid ${c.border}`,
                      borderRadius: 999,
                      textDecoration: w.omitted ? 'line-through' : undefined,
                      fontWeight: missed ? 600 : undefined,
                    }}
                  >
                    {w.text}
                  </span>
                );
              })}
            </div>
          )}
          {attempt.phones && attempt.phones.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }} aria-label="Score for each sound">
              {attempt.phones.map((p, i) => {
                const c = phoneColor(p.prob);
                return (
                  <span
                    key={`${p.ipa}-${i}`}
                    className="mono"
                    title={`${Math.round(p.prob * 100)}%`}
                    style={{ padding: '2px 8px', fontSize: 13, background: c.bg, border: `1px solid ${c.border}`, borderRadius: 999 }}
                  >
                    {p.ipa}
                  </span>
                );
              })}
            </div>
          )}
          <div className="mono" style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 4 }}>
            {attempt.overruled
              ? null
              : attempt.engine === 'gemini'
              ? `Gemini score ${attempt.score}`
              : attempt.engine === 'local'
                ? `On-device score ${attempt.score}`
                : `similarity ${Math.round(attempt.grade.similarity * 100)}%`}
          </div>
          {attempt.note && <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 2 }}>{attempt.note}</div>}
        </div>
      )}
    </div>
  );
}
