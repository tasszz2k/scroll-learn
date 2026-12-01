// Pure state transitions for the Facebook home feed time limit. Every
// function returns a new object and never mutates its input, so the storage
// layer can read-modify-write without surprises.

import type { FeedBudgetState, Settings } from './types';

export type FeedBudgetSettings = Pick<Settings, 'feedLimitMinutes' | 'feedPauseHours'>;

// Content scripts flush about every 15s. A larger delta means a bad or
// replayed report, and it must not lock the feed in one step.
export const MAX_USAGE_PER_CALL_MS = 60_000;

export function limitMs(settings: FeedBudgetSettings): number {
  return Math.max(1, settings.feedLimitMinutes) * 60_000;
}

export function pauseMs(settings: FeedBudgetSettings): number {
  return Math.max(1, settings.feedPauseHours) * 3_600_000;
}

export function isLocked(state: FeedBudgetState, now: number): boolean {
  return state.lockedUntil !== null && state.lockedUntil > now;
}

// Drops an expired lock and forgets unused time after a full pause length
// away from the feed, so old minutes do not carry over to a new session.
export function normalizeBudget(state: FeedBudgetState, now: number, settings: FeedBudgetSettings): FeedBudgetState {
  if (state.lockedUntil !== null) {
    if (state.lockedUntil > now) return state;
    return { usedMs: 0, lastActiveAt: state.lastActiveAt, lockedUntil: null };
  }
  if (state.usedMs > 0 && now - state.lastActiveAt >= pauseMs(settings)) {
    return { ...state, usedMs: 0 };
  }
  return state;
}

export function applyUsage(
  state: FeedBudgetState,
  ms: number,
  now: number,
  settings: FeedBudgetSettings,
): FeedBudgetState {
  const current = normalizeBudget(state, now, settings);
  if (isLocked(current, now)) return current;
  const delta = Math.min(Math.max(0, Number.isFinite(ms) ? ms : 0), MAX_USAGE_PER_CALL_MS);
  if (delta === 0) return current;
  const usedMs = current.usedMs + delta;
  if (usedMs >= limitMs(settings)) {
    return { usedMs: limitMs(settings), lastActiveAt: now, lockedUntil: now + pauseMs(settings) };
  }
  return { usedMs, lastActiveAt: now, lockedUntil: null };
}

export function remainingMs(state: FeedBudgetState, settings: FeedBudgetSettings): number {
  return Math.max(0, limitMs(settings) - state.usedMs);
}
