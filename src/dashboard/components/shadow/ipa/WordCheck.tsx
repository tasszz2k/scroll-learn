import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ipaLabel, ipaToSymbols, pickDrillSymbol } from '../../../../common/pronAudio/ipa';
import type { IpaCandidate, IpaSourceId } from '../../../../common/pronAudio/contracts';
import { lookupIpa } from '../../../../common/pronAudio/ipaSources';
import { getIpaCustomWords, saveIpaCustomWords } from '../../../../common/storage';
import type { IpaCustomWord } from '../../../../common/types';
import { PHONEMES, PHONEME_BY_SYMBOL } from './phonemes';
import SpeakAttempt from './SpeakAttempt';
import { useIpaProgress } from './useIpaProgress';
import { useWordPlayer } from './useWordPlayer';
import WordSoundNote from './WordSoundNote';

const ALL_SYMBOLS = PHONEMES.map((p) => p.symbol);
const VOWEL_SYMBOLS = PHONEMES.filter((p) => p.type === 'vowel').map((p) => p.symbol);
const INPUT_RE = /^[a-zA-Z][a-zA-Z' -]{0,39}$/;

type Lookup =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'done'; main: IpaCandidate | null; others: IpaCandidate[] };

const IPA_SOURCE_LABELS: Record<IpaSourceId, string> = {
  cmu: 'CMU',
  opendict: 'Open Dictionary',
  freedict: 'Free Dictionary',
};

export default function WordCheck() {
  const [input, setInput] = useState('');
  const [word, setWord] = useState('');
  const [lookup, setLookup] = useState<Lookup>({ kind: 'idle' });
  const [ipaText, setIpaText] = useState('');
  const [saved, setSaved] = useState<IpaCustomWord[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const player = useWordPlayer();
  // Latest lookup id: a slow lookup for an old word must not overwrite a newer one.
  const lookupId = useRef(0);
  const { recordProduction } = useIpaProgress();

  useEffect(() => {
    let cancelled = false;
    void getIpaCustomWords()
      .then((w) => { if (!cancelled) setSaved(w); })
      .catch(() => { /* list stays empty */ });
    return () => { cancelled = true; };
  }, []);

  const valid = INPUT_RE.test(input.trim());
  const isPhrase = word.includes(' ');

  const drillSymbol = useMemo(
    () => (ipaText.trim() ? pickDrillSymbol(ipaText, ALL_SYMBOLS, VOWEL_SYMBOLS) : null),
    [ipaText],
  );
  const chips = useMemo(() => {
    if (!ipaText.trim()) return [];
    const seen = new Set<string>();
    return ipaToSymbols(ipaText, ALL_SYMBOLS)
      .map((t) => t.symbol)
      .filter((s) => (seen.has(s) ? false : (seen.add(s), true)));
  }, [ipaText]);

  const run = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const w = input.trim().toLowerCase().replace(/\s+/g, ' ');
      if (!INPUT_RE.test(w)) return;
      setWord(w);
      setNote(null);
      player.play(w);
      const id = ++lookupId.current;
      if (w.includes(' ')) {
        setLookup({ kind: 'done', main: null, others: [] });
        setIpaText('');
        return;
      }
      setLookup({ kind: 'loading' });
      let found: { main: IpaCandidate | null; others: IpaCandidate[] };
      try {
        found = await lookupIpa(w);
      } catch {
        found = { main: null, others: [] };
      }
      if (id !== lookupId.current) return;
      setLookup({ kind: 'done', main: found.main, others: found.others });
      setIpaText(found.main?.ipa ?? '');
    },
    [input, player],
  );

  async function save() {
    if (!word || !drillSymbol) return;
    const phoneme = PHONEME_BY_SYMBOL[drillSymbol];
    if (!phoneme?.contrastWith) {
      setNote('This sound has no contrast sound yet, so the word cannot join the drill.');
      return;
    }
    const entry: IpaCustomWord = { word, ipa: ipaText.trim().replace(/[/[\]]/g, ''), symbol: drillSymbol, addedAt: Date.now() };
    const next = [entry, ...saved.filter((w) => w.word !== word)];
    const stored = await saveIpaCustomWords(next);
    setSaved(stored);
    setNote(`Saved. "${word}" will appear in the drill as a /${ipaLabel(drillSymbol)}/ item.`);
  }

  async function remove(w: string) {
    setSaved(await saveIpaCustomWords(saved.filter((x) => x.word !== w)));
  }

  const onFirstResult = useCallback(
    (pass: boolean) => {
      if (drillSymbol) recordProduction(drillSymbol, pass);
    },
    [drillSymbol, recordProduction],
  );

  return (
    <div className="card-flat" style={{ padding: 16, background: 'var(--card)', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="eyebrow">Try any word</div>
      <form onSubmit={(e) => void run(e)} style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          value={input}
          onChange={(ev) => setInput(ev.target.value)}
          placeholder="Type a word or short phrase"
          maxLength={40}
          className="input"
          style={{ flex: 1, fontSize: 14, padding: '8px 10px' }}
        />
        <button type="submit" className="btn btn-clay" disabled={!valid} style={{ padding: '8px 14px', fontSize: 13 }}>
          Hear it
        </button>
      </form>
      {input.trim() && !valid && (
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Use letters, spaces, hyphen or apostrophe only (40 characters at most).</div>
      )}

      {word && (
        <>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
            <span className="serif" style={{ fontSize: 26 }}>{word}</span>
            <button type="button" onClick={() => player.play(word)} className="btn btn-ghost" style={{ padding: '4px 10px', fontSize: 12 }}>
              Listen
            </button>
          </div>
          <WordSoundNote player={player} word={word} />

          {lookup.kind === 'loading' && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Looking up IPA...</div>}
          {lookup.kind === 'done' && !isPhrase && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {lookup.main === null && (
                <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                  IPA not found for this word. You can still listen and check your voice. It cannot join the drill.
                </div>
              )}
              <label style={{ fontSize: 12, color: 'var(--ink-3)', display: 'flex', alignItems: 'center', gap: 8 }}>
                US IPA (edit if it looks wrong)
                <input
                  type="text"
                  value={ipaText}
                  onChange={(ev) => setIpaText(ev.target.value)}
                  placeholder="for example ʃip"
                  className="input mono"
                  style={{ fontSize: 13, padding: '4px 8px', width: 180 }}
                />
              </label>
              {lookup.main && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: 'var(--ink-3)' }}>
                  <span>
                    Main: <span className="mono" style={{ color: 'var(--ink-2)' }}>/{lookup.main.ipa}/</span> ({IPA_SOURCE_LABELS[lookup.main.source]})
                  </span>
                  {lookup.others.length > 0 && <span>Other:</span>}
                  {lookup.others.map((c) => (
                    <button
                      key={`${c.source}:${c.ipa}`}
                      type="button"
                      onClick={() => setIpaText(c.ipa)}
                      className="btn btn-ghost mono"
                      style={{ padding: '2px 8px', fontSize: 12, borderRadius: 999, border: '1px solid var(--rule)' }}
                      title={`Use this IPA (${IPA_SOURCE_LABELS[c.source]})`}
                    >
                      /{c.ipa}/ <span style={{ color: 'var(--ink-4)' }}>{IPA_SOURCE_LABELS[c.source]}</span>
                    </button>
                  ))}
                </div>
              )}
              {chips.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {chips.map((s) => (
                    <span
                      key={s}
                      className="mono"
                      style={{
                        padding: '2px 8px',
                        fontSize: 12,
                        borderRadius: 999,
                        border: '1px solid var(--rule)',
                        background: s === drillSymbol ? 'var(--paper-2, #f0eada)' : 'transparent',
                        color: s === drillSymbol ? 'var(--clay-deep, #b1502d)' : 'var(--ink-2)',
                      }}
                      title={PHONEME_BY_SYMBOL[s]?.name}
                    >
                      /{ipaLabel(s)}/
                    </span>
                  ))}
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" onClick={() => void save()} disabled={!drillSymbol} className="btn btn-dark" style={{ fontSize: 12 }}>
                  Save to My words
                </button>
                {drillSymbol && (
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Drill sound: /{ipaLabel(drillSymbol)}/</span>
                )}
                {!drillSymbol && ipaText.trim() && (
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>No vowel sound found in this IPA.</span>
                )}
              </div>
              {note && <div style={{ fontSize: 12, color: 'var(--ink-2)' }}>{note}</div>}
            </div>
          )}

          <SpeakAttempt
            target={word}
            targetSymbol={drillSymbol}
            contrastSymbol={drillSymbol ? PHONEME_BY_SYMBOL[drillSymbol]?.contrastWith ?? null : null}
            resetKey={`word:${word}`}
            onFirstResult={onFirstResult}
          />
        </>
      )}

      {saved.length > 0 && (
        <div style={{ paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
          <div className="eyebrow" style={{ marginBottom: 6 }}>My words ({saved.length})</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {saved.map((w) => (
              <span
                key={w.word}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 2,
                  padding: '2px 4px 2px 12px',
                  background: 'var(--card)',
                  border: '1px solid var(--rule-2)',
                  borderRadius: 999,
                  fontSize: 13,
                }}
              >
                <button data-word-hint
                  type="button"
                  onClick={() => { setInput(w.word); player.play(w.word); }}
                  title={`Hear "${w.word}"`}
                  style={{ display: 'inline-flex', alignItems: 'baseline', gap: 6, padding: '3px 4px', background: 'none', border: 'none', borderRadius: 999, cursor: 'pointer', font: 'inherit', color: 'var(--ink)' }}
                >
                  <span style={{ fontWeight: 600 }}>{w.word}</span>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>/{ipaLabel(w.symbol)}/</span>
                </button>
                <button
                  type="button"
                  onClick={() => void remove(w.word)}
                  aria-label={`Remove ${w.word}`}
                  title="Remove"
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, background: 'none', border: 'none', borderRadius: 999, cursor: 'pointer', color: 'var(--ink-3)', fontSize: 14, lineHeight: 1 }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--paper-2)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}
                >
                  {'\u00D7'}
                </button>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
