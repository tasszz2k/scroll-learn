import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { translateWithDictionary, type DictionarySense } from '../../../common/translate';
import { playWord } from '../../../common/pronAudio/playWord';
import { formatIpa, useWordIpa } from './ipa/useWordIpa';
import { isChromeText, wordAt } from './wordAt';

// Long enough that moving the mouse across a line does not open a card per word.
const OPEN_DELAY_MS = 400;
// The card overlaps the word, so the pointer can move into it without leaving.
const OVERLAP = 3;
const CARD_WIDTH = 260;

interface Hovered {
  word: string;
  rect: DOMRect;
}

interface Meaning {
  translation: string;
  senses: DictionarySense[];
}

const meanings = new Map<string, Meaning>();

function hitTest(x: number, y: number): Hovered | null {
  const range = document.caretRangeFromPoint?.(x, y);
  const node = range?.startContainer;
  if (!range || node?.nodeType !== Node.TEXT_NODE) return null;
  if (!node.parentElement || isChromeText(node.parentElement)) return null;
  const span = wordAt(node.textContent ?? '', range.startOffset);
  if (!span) return null;
  range.setStart(node, span.start);
  range.setEnd(node, span.end);
  // caretRangeFromPoint snaps to the nearest text, even from empty space.
  const rect = range.getBoundingClientRect();
  if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return null;
  return { word: span.word.toLowerCase(), rect };
}

function Card({ word }: { word: string }) {
  const ipa = useWordIpa([word]);
  const [meaning, setMeaning] = useState<Meaning | null | undefined>(() => meanings.get(word));

  useEffect(() => {
    if (meanings.has(word)) return;
    let cancelled = false;
    void translateWithDictionary(word, 'en', 'vi')
      .then((found) => {
        meanings.set(word, found);
        if (!cancelled) setMeaning(found);
      })
      .catch(() => {
        if (!cancelled) setMeaning(null);
      });
    return () => { cancelled = true; };
  }, [word]);

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
        <strong className="serif" style={{ fontSize: 18 }}>{word}</strong>
        <span className="mono" style={{ color: 'var(--ink-2)' }}>{formatIpa(ipa[word])}</span>
        <button
          type="button"
          onClick={() => playWord(word)}
          className="btn btn-ghost"
          style={{ padding: '2px 10px', fontSize: 12, marginLeft: 'auto' }}
        >
          Play
        </button>
      </div>
      {meaning === undefined && <div style={{ color: 'var(--ink-4)' }}>...</div>}
      {meaning === null && <div style={{ color: 'var(--ink-4)' }}>No meaning. Check your connection.</div>}
      {meaning && (
        <>
          <div style={{ marginTop: 4, fontWeight: 600 }}>{meaning.translation}</div>
          {meaning.senses.slice(0, 3).map((s) => (
            <div key={s.posLabel} style={{ marginTop: 2, color: 'var(--ink-2)' }}>
              <em>{s.posLabel}</em>: {s.terms.slice(0, 4).join(', ')}
            </div>
          ))}
        </>
      )}
    </>
  );
}

// Shows IPA and meaning for an English practice word under the pointer. It reads the
// text at the pointer, so no screen has to wrap its words.
export default function WordHover({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Hovered | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const cancelTimers = useCallback(() => {
    window.clearTimeout(openTimer.current);
    pending.current = null;
  }, []);

  const close = useCallback(() => {
    cancelTimers();
    setShown(null);
  }, [cancelTimers]);

  useEffect(() => {
    // The card is fixed to the viewport, so a scroll detaches it from its word.
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('scroll', close, true);
      cancelTimers();
    };
  }, [close, cancelTimers]);

  function handleMove(e: MouseEvent) {
    if (cardRef.current?.contains(e.target as Node)) return;
    // A held button means the learner is selecting text.
    const hit = e.buttons ? null : hitTest(e.clientX, e.clientY);
    const key = hit ? `${hit.word}:${hit.rect.left}:${hit.rect.top}` : null;
    if (key !== null && key === pending.current) return;
    close();
    pending.current = key;
    if (hit) openTimer.current = window.setTimeout(() => setShown(hit), OPEN_DELAY_MS);
  }

  const below = shown ? shown.rect.bottom < window.innerHeight - 180 : true;

  return (
    <div onMouseMove={handleMove} onMouseLeave={close}>
      {children}
      {shown && (
        <div
          ref={cardRef}
          role="tooltip"
          className="card-flat"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            zIndex: 10000,
            width: CARD_WIDTH,
            left: Math.max(8, Math.min(shown.rect.left, window.innerWidth - CARD_WIDTH - 8)),
            ...(below ? { top: shown.rect.bottom - OVERLAP } : { bottom: window.innerHeight - shown.rect.top - OVERLAP }),
            padding: '10px 12px',
            fontSize: 13,
            lineHeight: 1.4,
            textAlign: 'left',
            background: 'var(--card)',
            color: 'var(--ink)',
            boxShadow: '0 6px 20px rgba(0,0,0,0.18)',
          }}
        >
          <Card key={shown.word} word={shown.word} />
        </div>
      )}
    </div>
  );
}
