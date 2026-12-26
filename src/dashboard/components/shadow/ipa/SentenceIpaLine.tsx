import { useMemo } from 'react';
import { sentenceIpaText, sentenceWords } from './sentenceIpa';
import { useWordIpa } from './useWordIpa';

interface SentenceIpaLineProps {
  sentence: string;
}

// Dictionary forms joined in order. Real speech links and reduces words
// (for example "by the" runs together), so this is a guide, not a recording.
export default function SentenceIpaLine({ sentence }: SentenceIpaLineProps) {
  const words = useMemo(() => sentenceWords(sentence), [sentence]);
  const unique = useMemo(() => Array.from(new Set(words)), [words]);
  const ipa = useWordIpa(unique);

  if (words.length === 0) return null;
  return (
    <div style={{ marginTop: 6 }}>
      <div className="mono" style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.5 }}>
        /{sentenceIpaText(words, ipa)}/
      </div>
      <div style={{ fontSize: 11, color: 'var(--ink-4)', marginTop: 2 }}>
        US IPA of each word. In fast speech some words link or soften.
      </div>
    </div>
  );
}
