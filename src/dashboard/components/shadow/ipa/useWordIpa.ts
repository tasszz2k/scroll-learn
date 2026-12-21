import { useEffect, useState } from 'react';
import { lookupIpa } from '../../../../common/pronAudio/ipaSources';
import { normalizeIpa } from '../../../../common/pronAudio/ipa';

// word -> US IPA. undefined while loading, null when none was found, so a
// missing word never blocks the screen.
export type WordIpaMap = Record<string, string | null | undefined>;

export function useWordIpa(words: string[]): WordIpaMap {
  const [ipa, setIpa] = useState<WordIpaMap>({});
  const key = words.join('|');

  useEffect(() => {
    let cancelled = false;
    for (const w of key.split('|')) {
      if (!w) continue;
      void lookupIpa(w)
        .then((found) => {
          if (cancelled) return;
          setIpa((prev) => ({ ...prev, [w]: found.main ? normalizeIpa(found.main.ipa) : null }));
        })
        .catch(() => {
          if (!cancelled) setIpa((prev) => ({ ...prev, [w]: null }));
        });
    }
    return () => { cancelled = true; };
  }, [key]);

  return ipa;
}

export function formatIpa(value: string | null | undefined): string {
  return value === undefined ? '...' : value ? `/${value}/` : '-';
}
