/**
 * Content blocker entry point, injected at document_start.
 *
 * The quiz script (content.ts) runs at document_idle, which is too late for
 * the blocker: the first feed posts (and their ads) are already painted by
 * then. This script owns the blocker lifecycle so it can observe the DOM
 * from the first node.
 */

import type { FeedBudgetState, Settings } from '@/common/types';
import { STORAGE_KEYS } from '@/common/types';
import { getRawFeedBudget, getSettings } from '@/common/storage';
import { startFeedPause, updateFeedPause } from './feedPause';
import { getYtFilterState, startYoutubeLanguage, updateYoutubeLanguage } from './youtubeLanguage';
import {
  getBlockedCount,
  getBlockedCounts,
  getBlockerHealth,
  getBlockerSample,
  startBlocker,
  updateBlocker,
} from './blocker';

function isExtensionContextInvalidated(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes('extension context invalidated');
}

// Reads chrome.storage directly instead of asking the background, because
// waking the service worker can cost hundreds of milliseconds at page load.
async function boot() {
  let settings: Settings;
  let feedBudget: FeedBudgetState;
  try {
    [settings, feedBudget] = await Promise.all([getSettings(), getRawFeedBudget()]);
  } catch (error) {
    if (!isExtensionContextInvalidated(error)) console.error('[ScrollLearn] Blocker failed to load settings:', error);
    return;
  }
  // First, because its cards must be decided before the first paint.
  startYoutubeLanguage(settings);
  startBlocker(settings);
  // Independent of the blocker and its ignore list.
  startFeedPause(settings, feedBudget);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEYS.SETTINGS]) return;
    const old = changes[STORAGE_KEYS.SETTINGS].oldValue as Settings | undefined;
    const next = changes[STORAGE_KEYS.SETTINGS].newValue as Settings | undefined;
    // keywordHits is a stats-only write from increment_keyword_hits. A reload
    // calls unhideAll(), which would un-hide the posts that produced the hits
    // and loop forever.
    if (old && next) {
      const strip = (s: Settings) => { const { keywordHits: _kh, ...rest } = s; return rest; };
      if (JSON.stringify(strip(old)) === JSON.stringify(strip(next))) return;
    }
    getSettings().then((next) => {
      updateBlocker(next);
      updateFeedPause(next);
      updateYoutubeLanguage(next);
    }).catch((error) => {
      if (!isExtensionContextInvalidated(error)) console.error('[ScrollLearn] Blocker failed to reload settings:', error);
    });
  });
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'get_blocked_count') {
    sendResponse({ count: getBlockedCount(), counts: getBlockedCounts(), health: getBlockerHealth() });
    return false;
  }
  if (message?.type === 'get_blocker_sample') {
    sendResponse({ sample: getBlockerSample() });
    return false;
  }
  if (message?.type === 'get_yt_filter_state') {
    sendResponse(getYtFilterState());
    return false;
  }
  return false;
});

void boot();
