import { useEffect, useState } from 'react';
import { listClipKeys } from '../../../../common/pronAudio/store';
import { getCached } from '../../../../common/tts/audioCache';
import { PHONEMES } from './phonemes';
import { buildPreloadItems, type PreloadSentenceEngine } from './preloadPlan';
import type { PreloadProgress } from './preloadRunner';
import { resolveElevenVoice, resolveKokoroVoice } from './sentenceVoiceId';

export interface CachedCounts {
  words: Partial<Record<string, number>>;
  sentences: Partial<Record<PreloadSentenceEngine, number>>;
}

const ENGINES: PreloadSentenceEngine[] = ['elevenlabs-api', 'kokoro-api', 'kokoro-local'];

async function countCached(): Promise<CachedCounts> {
  const items = buildPreloadItems(PHONEMES, { words: true, sentences: true });
  const wanted = new Set(items.filter((i) => i.kind === 'word').map((i) => i.text));
  const words: CachedCounts['words'] = {};
  for (const key of await listClipKeys()) {
    const [source, word] = key.split('|');
    if (wanted.has(word)) words[source] = (words[source] ?? 0) + 1;
  }
  const sentences: CachedCounts['sentences'] = {};
  for (const engine of ENGINES) {
    const voice = await (engine === 'elevenlabs-api' ? resolveElevenVoice() : Promise.resolve(resolveKokoroVoice()))
      .catch(() => null);
    if (!voice) continue;
    let n = 0;
    for (const item of items) {
      if (item.kind === 'sentence' && (await getCached({ providerId: engine, voice, text: item.text }))) n++;
    }
    sentences[engine] = n;
  }
  return { words, sentences };
}

// Recounts when a job ends and every 10 items while it runs.
export function useCachedCounts(progress: PreloadProgress): CachedCounts {
  const [counts, setCounts] = useState<CachedCounts>({ words: {}, sentences: {} });
  const tick = `${progress.state}|${Math.floor(progress.done / 10)}`;
  useEffect(() => {
    let cancelled = false;
    void countCached()
      .then((c) => { if (!cancelled) setCounts(c); })
      .catch(() => { /* keep the last counts */ });
    return () => { cancelled = true; };
  }, [tick]);
  return counts;
}
