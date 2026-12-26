// Pure rollup of the Foundation listening drill for the practice plan. No
// React, no chrome.* so it is easy to unit test.

import type { IpaProgress } from '../../../common/types';
import { PHONEME_BY_SYMBOL } from './ipa/phonemes';

export interface WeakListeningSound {
  symbol: string;
  correct: number;
  total: number;
  accuracy: number; // 0..1
  lastSeen: number; // Unix ms
}

// Matches the listening side of `isMastered` (80%), so a sound leaves this
// list at the same point where the Foundation badge would flip.
const WEAK_BELOW_ACCURACY = 0.8;
// Too few answers say nothing: one miss would flag a sound at 0%.
const MIN_ATTEMPTS = 3;

export function weakListeningSounds(progress: IpaProgress): WeakListeningSound[] {
  const out: WeakListeningSound[] = [];
  for (const [symbol, entry] of Object.entries(progress)) {
    // Saved progress can name a sound that the lab has since removed.
    if (!PHONEME_BY_SYMBOL[symbol]) continue;
    if (!entry || entry.total < MIN_ATTEMPTS) continue;
    const accuracy = entry.correct / entry.total;
    if (accuracy >= WEAK_BELOW_ACCURACY) continue;
    out.push({
      symbol,
      correct: entry.correct,
      total: entry.total,
      accuracy,
      lastSeen: entry.lastSeen,
    });
  }
  out.sort((a, b) => a.accuracy - b.accuracy || b.total - a.total || a.symbol.localeCompare(b.symbol));
  return out;
}
