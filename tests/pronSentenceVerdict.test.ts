import { describe, expect, it } from 'vitest';
import {
  buildSentenceGrade,
  SENTENCE_CLOSE_PROB,
  SENTENCE_PASS_PROB,
  type SentenceScoreLike,
} from '../src/common/pronScorer/verdict';
import { sentenceKey } from '../src/common/pronScorer/sentenceKey';

const TARGET = 'The first bird heard the early worm.';

function result(prob: number, probs: number[], omitted: number[] = []): SentenceScoreLike {
  const texts = ['The', 'first', 'bird', 'heard', 'the', 'early', 'worm'];
  return {
    prob,
    words: texts.map((text, i) => ({
      text,
      prob: probs[i],
      omitted: omitted.includes(i),
      phones: [{ ipa: 'ɜ', prob: probs[i] }],
    })),
  };
}

const GOOD = [0.9, 0.8, 0.8, 0.85, 0.9, 0.7, 0.8];

describe('buildSentenceGrade', () => {
  it('passes a clear sentence and reports the target as heard', () => {
    const r = buildSentenceGrade({ target: TARGET, result: result(0.8, GOOD) });
    expect(r.grade.verdict).toBe('pass');
    expect(r.grade.heard).toBe(TARGET);
    expect(r.weakest).toBeNull();
    expect(r.tip).toBeUndefined();
  });

  it('does not pass when one word is missed, even with a good sentence score', () => {
    const probs = [...GOOD];
    probs[2] = 0.1;
    const r = buildSentenceGrade({ target: TARGET, result: result(0.7, probs) });
    expect(r.grade.verdict).toBe('close');
    expect(r.weakest?.text).toBe('bird');
    expect(r.tip).toContain('bird');
  });

  it('treats an omitted word as missed and says so', () => {
    const r = buildSentenceGrade({ target: TARGET, result: result(0.6, GOOD, [3]) });
    expect(r.grade.verdict).toBe('close');
    expect(r.weakest?.text).toBe('heard');
    expect(r.tip).toContain('not heard');
    expect(r.grade.heard).not.toContain('heard');
  });

  it('misses a low sentence score', () => {
    const r = buildSentenceGrade({ target: TARGET, result: result(SENTENCE_CLOSE_PROB - 0.05, GOOD) });
    expect(r.grade.verdict).toBe('miss');
  });

  it('misses when too many words are missed', () => {
    const probs = [0.1, 0.1, 0.1, 0.1, 0.8, 0.8, 0.8];
    const r = buildSentenceGrade({ target: TARGET, result: result(0.5, probs) });
    expect(r.grade.verdict).toBe('miss');
  });

  it('needs the pass threshold for a pass', () => {
    const r = buildSentenceGrade({ target: TARGET, result: result(SENTENCE_PASS_PROB - 0.05, GOOD) });
    expect(r.grade.verdict).toBe('close');
  });

  it('misses when no words came back', () => {
    const r = buildSentenceGrade({ target: TARGET, result: { prob: 0, words: [] } });
    expect(r.grade.verdict).toBe('miss');
    expect(r.words).toEqual([]);
  });
});

describe('sentenceKey', () => {
  it('ignores case and extra spaces', () => {
    expect(sentenceKey('  The  First bird. ')).toBe('the first bird.');
  });
});
