// Loads Cambridge clips for the preload job, one word at a time. The publisher
// does not want heavy automated traffic, so this pauses between words and ends
// the job at the first refusal instead of retrying.

import type { CambridgeFetchResult } from '../../../../common/pronAudio/cambridge';
import { PreloadStop, type WordOutcome } from './preloadRunner';

export const CAMBRIDGE_DELAY_MS = 2000;
// This many misses together points to a page layout change, not to rare words.
export const MAX_MISSES_IN_ROW = 15;

export interface CambridgeTab {
  fetchWord: (word: string) => Promise<CambridgeFetchResult>;
  close: () => Promise<unknown>;
}

export interface CambridgeLoaderDeps {
  openTab: () => Promise<CambridgeTab>;
  isKnownMissing: (word: string) => Promise<boolean>;
  rememberMissing: (word: string) => Promise<void>;
  wait: (ms: number) => Promise<void>;
}

export function createCambridgeLoader(deps: CambridgeLoaderDeps) {
  // Opened on the first request, so a fully cached run shows no tab.
  let tab: CambridgeTab | null = null;
  let misses = 0;
  return {
    async load(word: string): Promise<WordOutcome> {
      if (await deps.isKnownMissing(word)) return 'missing';
      if (tab) await deps.wait(CAMBRIDGE_DELAY_MS);
      tab ??= await deps.openTab();
      const result = await tab.fetchWord(word);
      if (result === 'blocked') {
        throw new PreloadStop('Cambridge refused the request or the tab closed. Stopped. Try again much later.');
      }
      if (result === 'saved') {
        misses = 0;
        return 'loaded';
      }
      await deps.rememberMissing(word);
      if (++misses >= MAX_MISSES_IN_ROW) {
        throw new PreloadStop(`${MAX_MISSES_IN_ROW} words in a row had no clip. The page layout may have changed.`);
      }
      return 'missing';
    },
    async close(): Promise<void> {
      await tab?.close();
      tab = null;
    },
  };
}
