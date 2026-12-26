// Pure bookkeeping for the words a learner gets wrong in listening questions.
// No React, no chrome.* so it is easy to unit test.

import type { IpaMissedWord, IpaProgress } from '../../../../common/types';
import { PHONEME_BY_SYMBOL } from './phonemes';

// A word leaves the list after this many correct answers in a row, so the
// list shows what is still hard and does not grow forever.
export const CLEAR_AFTER_RIGHT = 2;
// Per sound. The oldest miss is dropped first.
export const MAX_MISSED_PER_SOUND = 30;

export interface MissedAnswer {
  word: string;
  // The choice the learner made. Only used when the answer was wrong.
  picked: string;
  correct: boolean;
}

export interface MissedWordRow extends IpaMissedWord {
  symbol: string;
}

function norm(word: string): string {
  return word.trim().toLowerCase();
}

export function updateMissedWords(
  list: readonly IpaMissedWord[] | undefined,
  answer: MissedAnswer,
  now: number,
): IpaMissedWord[] {
  const word = norm(answer.word);
  const current = list ?? [];
  if (!word) return [...current];

  if (answer.correct) {
    // A right answer on a word counts for every wrong choice recorded for it.
    const next: IpaMissedWord[] = [];
    for (const row of current) {
      if (norm(row.word) !== word) {
        next.push(row);
        continue;
      }
      const rightInRow = row.rightInRow + 1;
      if (rightInRow < CLEAR_AFTER_RIGHT) next.push({ ...row, rightInRow });
    }
    return next;
  }

  const picked = answer.picked.trim().toLowerCase();
  if (!picked) return [...current];
  const idx = current.findIndex((r) => norm(r.word) === word && r.picked.toLowerCase() === picked);
  let next: IpaMissedWord[];
  if (idx >= 0) {
    next = current.map((r, i) =>
      i === idx ? { ...r, count: r.count + 1, lastMissedAt: now, rightInRow: 0 } : r,
    );
  } else {
    next = [...current, { word, picked: answer.picked.trim(), count: 1, lastMissedAt: now, rightInRow: 0 }];
  }
  // A miss also restarts the clear count of the same word with another choice.
  next = next.map((r) => (norm(r.word) === word ? { ...r, rightInRow: 0 } : r));
  if (next.length > MAX_MISSED_PER_SOUND) {
    next = [...next].sort((a, b) => b.lastMissedAt - a.lastMissedAt).slice(0, MAX_MISSED_PER_SOUND);
  }
  return next;
}

// Newest miss first. Skips sounds that the lab no longer has, because saved
// progress can outlive a removed sound.
export function listMissedWords(progress: IpaProgress, symbol?: string): MissedWordRow[] {
  const out: MissedWordRow[] = [];
  for (const [sym, entry] of Object.entries(progress)) {
    if (symbol && sym !== symbol) continue;
    if (!PHONEME_BY_SYMBOL[sym]) continue;
    for (const row of entry?.missedWords ?? []) out.push({ ...row, symbol: sym });
  }
  out.sort((a, b) => b.lastMissedAt - a.lastMissedAt || a.word.localeCompare(b.word));
  return out;
}
