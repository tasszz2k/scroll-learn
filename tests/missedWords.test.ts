import { describe, expect, it } from 'vitest';
import {
  CLEAR_AFTER_RIGHT,
  MAX_MISSED_PER_SOUND,
  listMissedWords,
  updateMissedWords,
} from '../src/dashboard/components/shadow/ipa/missedWords';
import type { IpaMissedWord, IpaProgress } from '../src/common/types';

const miss = (word: string, picked: string) => ({ word, picked, correct: false });
const hit = (word: string) => ({ word, picked: '', correct: true });

describe('updateMissedWords', () => {
  it('adds a missed word', () => {
    const out = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    expect(out).toEqual([{ word: 'duck', picked: 'dock', count: 1, lastMissedAt: 10, rightInRow: 0 }]);
  });

  it('counts a repeated miss of the same word and choice', () => {
    let list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    list = updateMissedWords(list, miss('Duck', 'dock'), 20);
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(2);
    expect(list[0].lastMissedAt).toBe(20);
  });

  it('keeps a different wrong choice for the same word as its own row', () => {
    let list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    list = updateMissedWords(list, miss('duck', 'dug'), 20);
    expect(list.map((r) => r.picked)).toEqual(['dock', 'dug']);
  });

  it('removes a word after enough correct answers in a row', () => {
    let list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    for (let i = 0; i < CLEAR_AFTER_RIGHT - 1; i++) {
      list = updateMissedWords(list, hit('duck'), 20 + i);
      expect(list).toHaveLength(1);
    }
    list = updateMissedWords(list, hit('duck'), 30);
    expect(list).toEqual([]);
  });

  it('restarts the clear count on a new miss', () => {
    let list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    list = updateMissedWords(list, hit('duck'), 20);
    expect(list[0].rightInRow).toBe(1);
    list = updateMissedWords(list, miss('duck', 'dock'), 30);
    expect(list[0].rightInRow).toBe(0);
    list = updateMissedWords(list, hit('duck'), 40);
    expect(list).toHaveLength(1);
  });

  it('leaves other words alone on a correct answer', () => {
    let list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    list = updateMissedWords(list, hit('luck'), 20);
    expect(list[0].rightInRow).toBe(0);
  });

  it('ignores a miss without a word or choice', () => {
    expect(updateMissedWords([], miss('', 'dock'), 1)).toEqual([]);
    expect(updateMissedWords([], miss('duck', ' '), 1)).toEqual([]);
  });

  it('caps the list and drops the oldest miss first', () => {
    let list: IpaMissedWord[] = [];
    for (let i = 0; i <= MAX_MISSED_PER_SOUND; i++) {
      list = updateMissedWords(list, miss(`word${i}`, 'x'), i + 1);
    }
    expect(list).toHaveLength(MAX_MISSED_PER_SOUND);
    expect(list.some((r) => r.word === 'word0')).toBe(false);
    expect(list.some((r) => r.word === `word${MAX_MISSED_PER_SOUND}`)).toBe(true);
  });

  it('does not mutate its input', () => {
    const list = updateMissedWords(undefined, miss('duck', 'dock'), 10);
    const copy = JSON.parse(JSON.stringify(list));
    updateMissedWords(list, miss('duck', 'dock'), 20);
    updateMissedWords(list, hit('duck'), 20);
    expect(list).toEqual(copy);
  });
});

describe('listMissedWords', () => {
  const row = (word: string, lastMissedAt: number): IpaMissedWord => ({
    word,
    picked: 'x',
    count: 1,
    lastMissedAt,
    rightInRow: 0,
  });

  it('handles old entries without the field', () => {
    const p: IpaProgress = { 'ʌ': { correct: 1, total: 2, lastSeen: 1 } };
    expect(listMissedWords(p)).toEqual([]);
  });

  it('lists newest first with the sound, and can filter by sound', () => {
    const p: IpaProgress = {
      'ʌ': { correct: 0, total: 2, lastSeen: 1, missedWords: [row('duck', 5)] },
      'æ': { correct: 0, total: 2, lastSeen: 1, missedWords: [row('cat', 9)] },
    };
    expect(listMissedWords(p).map((r) => [r.word, r.symbol])).toEqual([['cat', 'æ'], ['duck', 'ʌ']]);
    expect(listMissedWords(p, 'ʌ').map((r) => r.word)).toEqual(['duck']);
  });

  it('skips sounds that the lab no longer has', () => {
    const p: IpaProgress = {
      'ɒ': { correct: 0, total: 2, lastSeen: 1, missedWords: [row('dock', 5)] },
    };
    expect(listMissedWords(p)).toEqual([]);
  });
});
