import { useCallback, useEffect, useRef, useState } from 'react';
import { ipaLabel } from '../../../../common/pronAudio/ipa';
import { PHONEMES, type Phoneme } from './phonemes';
import { createPreloadDeps, isFullyPreloaded } from './preloadDeps';
import {
  buildPreloadItems,
  DEFAULT_PRELOAD_OPTIONS,
  type PreloadOptions,
} from './preloadPlan';
import { EMPTY_PROGRESS, runPreload, type PreloadProgress } from './preloadRunner';

const OPTIONS_KEY = 'scroll-learn:ipa-preload-options';

function loadOptions(): PreloadOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (!raw) return DEFAULT_PRELOAD_OPTIONS;
    const v = JSON.parse(raw) as Partial<PreloadOptions>;
    return {
      words: typeof v.words === 'boolean' ? v.words : DEFAULT_PRELOAD_OPTIONS.words,
      sentences: typeof v.sentences === 'boolean' ? v.sentences : DEFAULT_PRELOAD_OPTIONS.sentences,
      wordSource: v.wordSource ?? DEFAULT_PRELOAD_OPTIONS.wordSource,
      sentenceEngine: v.sentenceEngine ?? DEFAULT_PRELOAD_OPTIONS.sentenceEngine,
    };
  } catch {
    return DEFAULT_PRELOAD_OPTIONS;
  }
}

export interface PreloadJob {
  options: PreloadOptions;
  setOptions: (next: PreloadOptions) => void;
  progress: PreloadProgress;
  // null: every sound. Otherwise the symbol of one sound.
  scope: string | null;
  running: boolean;
  start: (symbol: string | null) => Promise<void>;
  cancel: () => void;
}

// One preload job at a time. Nothing starts by itself: the learner presses a
// button, because sentences spend text-to-speech credits.
export function usePreload(): PreloadJob {
  const [options, setOptionsState] = useState<PreloadOptions>(loadOptions);
  const [progress, setProgress] = useState<PreloadProgress>(EMPTY_PROGRESS);
  const [scope, setScope] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runningRef = useRef(false);

  const setOptions = useCallback((next: PreloadOptions) => {
    try { localStorage.setItem(OPTIONS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    setOptionsState(next);
  }, []);

  const cancel = useCallback(() => abortRef.current?.abort(), []);

  const start = useCallback(async (symbol: string | null) => {
    if (runningRef.current) return;
    const phonemes: Phoneme[] = symbol === null ? PHONEMES : PHONEMES.filter((p) => p.symbol === symbol);
    const label = symbol === null ? 'All sounds' : `/${ipaLabel(symbol)}/`;
    setScope(symbol);

    if (!options.words && !options.sentences) {
      setProgress({ ...EMPTY_PROGRESS, label, message: 'Pick words, sentences, or both.' });
      return;
    }
    const items = buildPreloadItems(phonemes, options);
    runningRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress({ ...EMPTY_PROGRESS, state: 'running', label, total: items.length, message: 'Checking sources...' });
    try {
      const built = await createPreloadDeps(options);
      if (!built.ok) {
        setProgress({ ...EMPTY_PROGRESS, label, total: items.length, message: built.error });
        return;
      }
      try {
        await runPreload(items, options, built.deps, controller.signal, label, setProgress);
      } finally {
        await built.deps.dispose?.();
      }
    } finally {
      runningRef.current = false;
      abortRef.current = null;
    }
  }, [options]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return { options, setOptions, progress, scope, running: progress.state === 'running', start, cancel };
}

// Whether everything of one sound (under the current options) is already
// cached. null while checking. Re-checks when the options change or a job ends.
export function useSoundPreloaded(symbol: string, options: PreloadOptions, jobState: string): boolean | null {
  const [result, setResult] = useState<{ key: string; loaded: boolean } | null>(null);
  const key = `${symbol}|${JSON.stringify(options)}|${jobState}`;

  useEffect(() => {
    if (jobState === 'running') return;
    let cancelled = false;
    const phonemes = PHONEMES.filter((p) => p.symbol === symbol);
    void isFullyPreloaded(buildPreloadItems(phonemes, options), options)
      .catch(() => false)
      .then((loaded) => { if (!cancelled) setResult({ key, loaded }); });
    return () => { cancelled = true; };
  }, [symbol, options, jobState, key]);

  return result && result.key === key ? result.loaded : null;
}
