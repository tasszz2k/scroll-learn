import { localDateKey, MW_DAILY_LIMIT } from '../../../../common/pronAudio/mw';
import { createCambridgeLoader } from './cambridgeLoader';
import { openCambridgeTab } from './cambridgeTab';
import { resolveWordAudio } from '../../../../common/pronAudio/resolve';
import { DEFAULT_SOURCE_ORDER, normalizeWord } from '../../../../common/pronAudio/sources';
import { idbStore } from '../../../../common/pronAudio/store';
import { getMwUsage, getSettings } from '../../../../common/storage';
import { getTTSProvider } from '../../../../common/tts';
import { getCached } from '../../../../common/tts/audioCache';
import type { PreloadItem, PreloadOptions } from './preloadPlan';
import type { PreloadDeps } from './preloadRunner';
import { resolveElevenVoice, resolveKokoroVoice } from './sentenceVoiceId';

const CAMBRIDGE_MISSING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

// Renders one sentence into the audio cache without playing it. Resolves when
// the audio is stored (or was already), rejects when the engine fails, and
// resolves quietly when the signal aborts.
export function prefetchSentence(
  engine: PreloadOptions['sentenceEngine'],
  voice: string,
  text: string,
  signal: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const handle = getTTSProvider(engine).speak({
      text,
      voiceHint: voice,
      rate: 1,
      pitch: 1,
      cacheOnly: true,
      onEnd: () => resolve(),
      onError: (err) => reject(err),
    });
    signal.addEventListener('abort', () => {
      handle.stop();
      resolve();
    }, { once: true });
  });
}

export type PreloadDepsResult =
  | { ok: true; deps: PreloadDeps }
  | { ok: false; error: string };

// Checks that the chosen sources can run, then builds the real network and
// cache access for the runner.
export async function createPreloadDeps(opts: PreloadOptions): Promise<PreloadDepsResult> {
  const settings = await getSettings().catch(() => null);

  if (opts.words && opts.wordSource === 'mw' && !(settings?.mwLearnersApiKey ?? '').trim()) {
    return { ok: false, error: 'Merriam-Webster needs a Learner\'s API key in Settings.' };
  }

  let voice = '';
  if (opts.sentences) {
    const provider = getTTSProvider(opts.sentenceEngine);
    if (!(await provider.isReady())) {
      return { ok: false, error: `${provider.label} is not set up. Add its key in Settings, or pick another engine.` };
    }
    if (opts.sentenceEngine === 'elevenlabs-api') {
      const v = await resolveElevenVoice();
      if (!v) {
        return { ok: false, error: 'No ElevenLabs voice found. Add a voice to your account or pin one in Shadow practice.' };
      }
      voice = v;
    } else {
      voice = resolveKokoroVoice();
    }
  }

  const order = settings?.pronSourceOrder?.length ? settings.pronSourceOrder : DEFAULT_SOURCE_ORDER;

  const cambridge = createCambridgeLoader({
    openTab: openCambridgeTab,
    isKnownMissing: async (w) => ((await idbStore.getNegative(`cambridge|${w}`)) ?? 0) > Date.now(),
    rememberMissing: (w) => idbStore.putNegative(`cambridge|${w}`, Date.now() + CAMBRIDGE_MISSING_TTL_MS),
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  });

  return {
    ok: true,
    deps: {
      dispose: cambridge.close,
      hasWord: async (word, source) => {
        const w = normalizeWord(word);
        const sources = source === 'auto' ? order : [source];
        for (const s of sources) {
          if (await idbStore.getClip(`${s}|${w}`)) return true;
        }
        return false;
      },
      loadWord: async (word, source) => {
        // Cambridge has no URL to resolve: it is read from its own pages.
        if (source === 'cambridge') return cambridge.load(normalizeWord(word));
        const res = await resolveWordAudio(word, undefined, source === 'auto' ? undefined : source);
        return res ? 'loaded' : 'missing';
      },
      mwLimitReached: async () => {
        const usage = await getMwUsage().catch(() => null);
        return usage !== null && usage.date === localDateKey() && usage.count >= MW_DAILY_LIMIT;
      },
      hasSentence: async (text) => (await getCached({ providerId: opts.sentenceEngine, voice, text })) !== null,
      loadSentence: (text, signal) => prefetchSentence(opts.sentenceEngine, voice, text, signal),
    },
  };
}

// True when every item of the list is in the cache, or is a word the sources
// are known not to have (remembered for a week), so a repeat run would have
// nothing left to do. Reads the cache only: no network, no key check.
export async function isFullyPreloaded(
  items: readonly PreloadItem[],
  opts: PreloadOptions,
): Promise<boolean> {
  if (items.length === 0) return false;
  const settings = await getSettings().catch(() => null);
  const order = settings?.pronSourceOrder?.length ? settings.pronSourceOrder : DEFAULT_SOURCE_ORDER;
  const sources = opts.wordSource === 'auto' ? order : [opts.wordSource];
  const now = Date.now();

  let voice: string | null = null;
  if (items.some((i) => i.kind === 'sentence')) {
    voice = opts.sentenceEngine === 'elevenlabs-api' ? await resolveElevenVoice() : resolveKokoroVoice();
  }

  for (const item of items) {
    if (item.kind === 'sentence') {
      if (!voice) return false;
      if (!(await getCached({ providerId: opts.sentenceEngine, voice, text: item.text }))) return false;
      continue;
    }
    const w = normalizeWord(item.text);
    let hit = false;
    for (const s of sources) {
      if (await idbStore.getClip(`${s}|${w}`)) { hit = true; break; }
    }
    if (hit) continue;
    let settled = true;
    // Cambridge cannot be preloaded, so it never records a miss.
    for (const s of sources.filter((id) => id !== 'cambridge' || sources.length === 1)) {
      const until = await idbStore.getNegative(`${s}|${w}`);
      if (until === null || until <= now) { settled = false; break; }
    }
    if (!settled) return false;
  }
  return true;
}
