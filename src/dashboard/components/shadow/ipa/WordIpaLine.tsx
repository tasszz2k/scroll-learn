import { formatIpa, useWordIpa } from './useWordIpa';

interface WordIpaLineProps {
  words: string[];
  onPlay?: (word: string) => void;
}

// Shows the US IPA of each word once the learner has answered.
export default function WordIpaLine({ words, onPlay }: WordIpaLineProps) {
  const ipa = useWordIpa(words);

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 6, fontSize: 13 }}>
      {words.map((w) => (
        <span key={w}>
          {onPlay ? (
            <button data-word-hint
              type="button"
              onClick={() => onPlay(w)}
              className="btn btn-ghost"
              style={{ padding: '0 6px', fontSize: 13, fontWeight: 700 }}
              title={`Hear "${w}" again`}
            >
              {w}
            </button>
          ) : (
            <strong>{w}</strong>
          )}{' '}
          <span className="mono" style={{ color: 'var(--ink-2)' }}>
            {formatIpa(ipa[w])}
          </span>
        </span>
      ))}
    </div>
  );
}
