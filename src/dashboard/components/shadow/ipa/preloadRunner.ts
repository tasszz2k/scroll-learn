import type { PreloadItem, PreloadOptions } from './preloadPlan';

export type PreloadState = 'idle' | 'running' | 'done' | 'cancelled' | 'paused';

export interface PreloadFailure {
  kind: PreloadItem['kind'];
  text: string;
  reason: string;
}

export interface PreloadProgress {
  state: PreloadState;
  // What the job covers, for the status line: "All sounds" or "/iː/".
  label: string;
  total: number;
  // Items finished, whatever the outcome.
  done: number;
  alreadyCached: number;
  downloaded: number;
  failed: number;
  current: string | null;
  failures: PreloadFailure[];
  // Why the job stopped early (paused) or could not start.
  message: string | null;
}

export const EMPTY_PROGRESS: PreloadProgress = {
  state: 'idle',
  label: '',
  total: 0,
  done: 0,
  alreadyCached: 0,
  downloaded: 0,
  failed: 0,
  current: null,
  failures: [],
  message: null,
};

export type WordOutcome = 'loaded' | 'missing';

// Thrown by a loader when the whole job must stop, not just this item.
export class PreloadStop extends Error {}

// Network and cache access is injected so the runner can be tested without a
// browser.
export interface PreloadDeps {
  hasWord: (word: string, source: PreloadOptions['wordSource']) => Promise<boolean>;
  loadWord: (word: string, source: PreloadOptions['wordSource']) => Promise<WordOutcome>;
  // True once the Merriam-Webster daily cap is used up.
  mwLimitReached: () => Promise<boolean>;
  hasSentence: (text: string) => Promise<boolean>;
  // Rejects with an Error when the engine fails.
  loadSentence: (text: string, signal: AbortSignal) => Promise<void>;
  // Releases what the loaders opened.
  dispose?: () => Promise<void>;
}

const CONCURRENCY = 2;
// A failing engine (bad key, no credits) would fail every sentence. Stop early.
const MAX_CONSECUTIVE_SENTENCE_FAILURES = 3;
const MAX_LISTED_FAILURES = 50;

export async function runPreload(
  items: readonly PreloadItem[],
  opts: PreloadOptions,
  deps: PreloadDeps,
  signal: AbortSignal,
  label: string,
  onProgress: (p: PreloadProgress) => void,
): Promise<PreloadProgress> {
  let p: PreloadProgress = { ...EMPTY_PROGRESS, state: 'running', label, total: items.length };
  const emit = () => onProgress({ ...p, failures: [...p.failures] });
  emit();

  let next = 0;
  let stopMessage: string | null = null;
  let sentenceFailStreak = 0;

  const halt = (message: string) => {
    if (!stopMessage) stopMessage = message;
  };

  async function handle(item: PreloadItem): Promise<void> {
    p = { ...p, current: item.text };
    emit();
    try {
      if (item.kind === 'word') {
        if (await deps.hasWord(item.text, opts.wordSource)) {
          p = { ...p, alreadyCached: p.alreadyCached + 1 };
          return;
        }
        if (opts.wordSource === 'mw' && await deps.mwLimitReached()) {
          halt('Merriam-Webster daily limit reached. Run again tomorrow. Cached words are skipped.');
          return;
        }
        const out = await deps.loadWord(item.text, opts.wordSource);
        if (out === 'loaded') {
          p = { ...p, downloaded: p.downloaded + 1 };
        } else {
          p = fail(p, item, 'no recording found');
        }
        return;
      }
      if (await deps.hasSentence(item.text)) {
        p = { ...p, alreadyCached: p.alreadyCached + 1 };
        sentenceFailStreak = 0;
        return;
      }
      await deps.loadSentence(item.text, signal);
      if (signal.aborted) return;
      sentenceFailStreak = 0;
      p = { ...p, downloaded: p.downloaded + 1 };
    } catch (err) {
      if (signal.aborted) return;
      const reason = err instanceof Error ? err.message : String(err);
      p = fail(p, item, reason);
      if (err instanceof PreloadStop) halt(reason);
      if (item.kind === 'sentence' && ++sentenceFailStreak >= MAX_CONSECUTIVE_SENTENCE_FAILURES) {
        halt(`Stopped after ${MAX_CONSECUTIVE_SENTENCE_FAILURES} failed sentences in a row: ${reason}`);
      }
    } finally {
      p = { ...p, done: p.alreadyCached + p.downloaded + p.failed };
      emit();
    }
  }

  async function worker(): Promise<void> {
    while (!signal.aborted && !stopMessage) {
      const idx = next++;
      if (idx >= items.length) return;
      await handle(items[idx]);
    }
  }

  // Cambridge is read through one tab and must not get parallel requests.
  const workers = opts.words && opts.wordSource === 'cambridge' ? 1 : CONCURRENCY;
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, worker));

  p = {
    ...p,
    done: p.alreadyCached + p.downloaded + p.failed,
    current: null,
    state: signal.aborted ? 'cancelled' : stopMessage ? 'paused' : 'done',
    message: stopMessage,
  };
  emit();
  return p;
}

function fail(p: PreloadProgress, item: PreloadItem, reason: string): PreloadProgress {
  return {
    ...p,
    failed: p.failed + 1,
    failures: p.failures.length < MAX_LISTED_FAILURES
      ? [...p.failures, { kind: item.kind, text: item.text, reason }]
      : p.failures,
  };
}
