import { describe, it, expect } from 'vitest';

import {
  applyUsage,
  isLocked,
  normalizeBudget,
  remainingMs,
  MAX_USAGE_PER_CALL_MS,
} from '../src/common/feedBudget';
import { EMPTY_FEED_BUDGET, type FeedBudgetState } from '../src/common/types';

const settings = { feedLimitMinutes: 15, feedPauseHours: 2 };
const MIN = 60_000;
const HOUR = 3_600_000;
const T0 = 1_800_000_000_000;

function useMinutes(state: FeedBudgetState, minutes: number, start: number): FeedBudgetState {
  let s = state;
  for (let i = 0; i < minutes; i++) s = applyUsage(s, MIN, start + (i + 1) * MIN, settings);
  return s;
}

describe('applyUsage', () => {
  it('adds up active time', () => {
    const s = useMinutes(EMPTY_FEED_BUDGET, 5, T0);
    expect(s.usedMs).toBe(5 * MIN);
    expect(s.lockedUntil).toBeNull();
    expect(remainingMs(s, settings)).toBe(10 * MIN);
  });

  it('locks for the pause length when the limit is reached', () => {
    const s = useMinutes(EMPTY_FEED_BUDGET, 15, T0);
    const lockAt = T0 + 15 * MIN;
    expect(s.lockedUntil).toBe(lockAt + 2 * HOUR);
    expect(isLocked(s, lockAt + HOUR)).toBe(true);
    expect(remainingMs(s, settings)).toBe(0);
  });

  it('ignores usage while locked', () => {
    const locked = useMinutes(EMPTY_FEED_BUDGET, 15, T0);
    const after = applyUsage(locked, MIN, T0 + 20 * MIN, settings);
    expect(after).toEqual(locked);
  });

  it('caps a single report so one bad flush cannot lock the feed', () => {
    const s = applyUsage(EMPTY_FEED_BUDGET, 60 * MIN, T0, settings);
    expect(s.usedMs).toBe(MAX_USAGE_PER_CALL_MS);
    expect(s.lockedUntil).toBeNull();
  });

  it('ignores zero, negative and non-finite deltas', () => {
    expect(applyUsage(EMPTY_FEED_BUDGET, 0, T0, settings)).toEqual(EMPTY_FEED_BUDGET);
    expect(applyUsage(EMPTY_FEED_BUDGET, -5, T0, settings)).toEqual(EMPTY_FEED_BUDGET);
    expect(applyUsage(EMPTY_FEED_BUDGET, Number.NaN, T0, settings)).toEqual(EMPTY_FEED_BUDGET);
  });

  it('does not mutate its input', () => {
    const input: FeedBudgetState = { usedMs: MIN, lastActiveAt: T0, lockedUntil: null };
    const copy = { ...input };
    applyUsage(input, MIN, T0 + MIN, settings);
    expect(input).toEqual(copy);
  });
});

describe('normalizeBudget', () => {
  it('starts the budget again from 0 after the lock ends', () => {
    const locked = useMinutes(EMPTY_FEED_BUDGET, 15, T0);
    const end = locked.lockedUntil as number;
    expect(isLocked(locked, end)).toBe(false);
    const s = normalizeBudget(locked, end, settings);
    expect(s.lockedUntil).toBeNull();
    expect(s.usedMs).toBe(0);
  });

  it('forgets unused time after a full pause length away from the feed', () => {
    const s = useMinutes(EMPTY_FEED_BUDGET, 10, T0);
    const lastActive = s.lastActiveAt;
    expect(normalizeBudget(s, lastActive + 2 * HOUR - 1, settings).usedMs).toBe(10 * MIN);
    expect(normalizeBudget(s, lastActive + 2 * HOUR, settings).usedMs).toBe(0);
  });

  it('keeps an active lock unchanged', () => {
    const locked = useMinutes(EMPTY_FEED_BUDGET, 15, T0);
    expect(normalizeBudget(locked, T0 + 16 * MIN, settings)).toBe(locked);
  });
});
