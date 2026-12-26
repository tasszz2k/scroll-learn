import { describe, expect, it } from 'vitest';
import { weakListeningSounds } from '../src/dashboard/components/shadow/listeningWeakness';
import type { IpaProgress } from '../src/common/types';

describe('weakListeningSounds', () => {
  it('returns nothing for empty progress', () => {
    expect(weakListeningSounds({})).toEqual([]);
  });

  it('skips sounds with fewer than 3 attempts', () => {
    const p: IpaProgress = { 'ɪ': { correct: 0, total: 2, lastSeen: 1 } };
    expect(weakListeningSounds(p)).toEqual([]);
  });

  it('skips sounds at or above 80% accuracy', () => {
    const p: IpaProgress = {
      'iː': { correct: 8, total: 10, lastSeen: 1 },
      'uː': { correct: 10, total: 10, lastSeen: 1 },
    };
    expect(weakListeningSounds(p)).toEqual([]);
  });

  it('skips saved progress of a sound that no longer exists', () => {
    const p: IpaProgress = { 'ɒ': { correct: 1, total: 10, lastSeen: 1 } };
    expect(weakListeningSounds(p)).toEqual([]);
  });

  it('sorts weakest first, then by more attempts', () => {
    const p: IpaProgress = {
      'æ': { correct: 5, total: 10, lastSeen: 1 },
      'ɪ': { correct: 1, total: 4, lastSeen: 2 },
      'ʊ': { correct: 2, total: 8, lastSeen: 3 },
    };
    const out = weakListeningSounds(p);
    expect(out.map(s => s.symbol)).toEqual(['ʊ', 'ɪ', 'æ']);
    expect(out[0].accuracy).toBeCloseTo(0.25);
  });
});
