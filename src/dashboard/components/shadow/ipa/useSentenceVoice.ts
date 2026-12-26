import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SpeakLineHandle } from '../../../../common/speak';
import { getSettings } from '../../../../common/storage';
import { getTTSProvider } from '../../../../common/tts';
import { getCached } from '../../../../common/tts/audioCache';
import type { TTSJobStage, TTSProviderId } from '../../../../common/types';
import { TTS_PROVIDER_STORAGE_KEY } from '../readiness';
import { resolveElevenVoice, resolveKokoroVoice } from './sentenceVoiceId';

const PROVIDER_IDS: readonly TTSProviderId[] = [
  'elevenlabs-api',
  'kokoro-api',
  'kokoro-local',
  'web-speech',
];

export type SentenceVoiceStatus =
  | { kind: 'idle' }
  | { kind: 'working'; stage: TTSJobStage; queuePosition?: number }
  | { kind: 'error'; message: string };

export interface SentenceVoice {
  providerId: TTSProviderId;
  setProviderId: (id: TTSProviderId) => void;
  enableKokoroLocal: boolean;
  // Sentences already in the audio cache, per engine. null while scanning.
  cached: Record<'elevenlabs-api' | 'kokoro-api' | 'kokoro-local', number | null>;
  // False when the engine cannot run now (for example no API key).
  available: Record<TTSProviderId, boolean>;
  status: SentenceVoiceStatus;
  // onEnd fires when this line finishes or is replaced, so a caller can queue
  // a repeat.
  play: (text: string, rate: number, onEnd?: () => void) => void;
  stop: () => void;
}

function loadSavedProvider(): TTSProviderId {
  try {
    const v = localStorage.getItem(TTS_PROVIDER_STORAGE_KEY);
    if (v && (PROVIDER_IDS as readonly string[]).includes(v)) return v as TTSProviderId;
  } catch { /* storage blocked: use the default */ }
  return 'web-speech';
}

// Plays practice sentences through the engine chosen in Shadow practice. The
// cloud engines cache each rendered sentence in IndexedDB, so a replay (and
// the Slow button, which only changes playbackRate) costs no credits.
export function useSentenceVoice(sentences: readonly string[]): SentenceVoice {
  const [savedProvider, setSavedProvider] = useState<TTSProviderId>(loadSavedProvider);
  const [enableKokoroLocal, setEnableKokoroLocal] = useState(false);
  const [elevenVoice, setElevenVoice] = useState<string | null>(null);
  const [cached, setCached] = useState<SentenceVoice['cached']>({
    'elevenlabs-api': null,
    'kokoro-api': null,
    'kokoro-local': null,
  });
  const [available, setAvailable] = useState<SentenceVoice['available']>({
    'elevenlabs-api': true,
    'kokoro-api': true,
    'kokoro-local': true,
    'web-speech': true,
  });
  const [status, setStatus] = useState<SentenceVoiceStatus>({ kind: 'idle' });
  const [bump, setBump] = useState(0);
  const handleRef = useRef<SpeakLineHandle | null>(null);
  const [kokoroVoice] = useState(resolveKokoroVoice);

  // A saved Kokoro Local choice is invalid while the engine is off in
  // Settings, the same rule ShadowPlayer applies.
  const providerId: TTSProviderId =
    savedProvider === 'kokoro-local' && !enableKokoroLocal ? 'web-speech' : savedProvider;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const settings = await getSettings();
        if (!cancelled) setEnableKokoroLocal(Boolean(settings.enableKokoroLocal));
      } catch { /* keep Kokoro Local off */ }
      const voice = await resolveElevenVoice();
      if (!cancelled) setElevenVoice(voice);
    })();
    return () => { cancelled = true; };
  }, []);

  const sentenceKey = useMemo(() => sentences.join('\n'), [sentences]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const list = sentenceKey ? sentenceKey.split('\n') : [];
      async function count(id: TTSProviderId, voice: string | null): Promise<number> {
        if (!voice) return 0;
        let n = 0;
        for (const text of list) {
          if (await getCached({ providerId: id, voice, text })) n++;
        }
        return n;
      }
      const [eleven, kokoro, local] = await Promise.all([
        count('elevenlabs-api', elevenVoice),
        count('kokoro-api', kokoroVoice),
        count('kokoro-local', kokoroVoice),
      ]);
      const ready = await Promise.all(PROVIDER_IDS.map(async (id) => {
        try { return [id, await getTTSProvider(id).isReady()] as const; }
        catch { return [id, false] as const; }
      }));
      if (cancelled) return;
      setCached({ 'elevenlabs-api': eleven, 'kokoro-api': kokoro, 'kokoro-local': local });
      setAvailable(Object.fromEntries(ready) as SentenceVoice['available']);
    })();
    return () => { cancelled = true; };
  }, [sentenceKey, elevenVoice, kokoroVoice, bump, providerId]);

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setStatus({ kind: 'idle' });
  }, []);

  const setProviderId = useCallback((id: TTSProviderId) => {
    try { localStorage.setItem(TTS_PROVIDER_STORAGE_KEY, id); } catch { /* ignore */ }
    handleRef.current?.stop();
    handleRef.current = null;
    setStatus({ kind: 'idle' });
    setSavedProvider(id);
  }, []);

  const play = useCallback((text: string, rate: number, onDone?: () => void) => {
    handleRef.current?.stop();
    const provider = getTTSProvider(providerId);
    const voiceHint = providerId === 'elevenlabs-api'
      ? elevenVoice
      : providerId === 'web-speech'
        ? null
        : kokoroVoice;
    handleRef.current = provider.speak({
      text,
      voiceHint,
      rate,
      pitch: 1,
      onStatus: (stage, detail) => {
        if (stage === 'done') setStatus({ kind: 'idle' });
        else if (stage === 'error') setStatus({ kind: 'error', message: detail?.message ?? 'Audio failed' });
        else setStatus({ kind: 'working', stage, queuePosition: detail?.queuePosition });
      },
      onEnd: () => {
        setStatus((s) => (s.kind === 'error' ? s : { kind: 'idle' }));
        if (provider.cacheable) setBump((b) => b + 1);
        onDone?.();
      },
      onError: (err) => setStatus({ kind: 'error', message: err.message }),
    });
  }, [providerId, elevenVoice, kokoroVoice]);

  useEffect(() => () => {
    handleRef.current?.stop();
    handleRef.current = null;
  }, []);

  return { providerId, setProviderId, enableKokoroLocal, cached, available, status, play, stop };
}
