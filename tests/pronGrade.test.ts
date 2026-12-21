import { describe, expect, it } from 'vitest';
import { classify, gradeAttempt, normalizeSpoken, verdictMessage } from '../src/common/pronGrade';
import { findPairWord } from '../src/dashboard/components/shadow/ipa/pairs';
import {
  cleanPattern,
  highlightPattern,
  pickSpellingQuestion,
} from '../src/dashboard/components/shadow/ipa/spelling';
import { buildWordCheckPrompt, parseWordCheckJSON } from '../src/dashboard/components/shadow/ipa/wordGemini';

const alt = (t: string, c = 0.9) => ({ transcript: t, confidence: c });

describe('gradeAttempt', () => {
  it('passes an exact word', () => {
    const r = gradeAttempt({ target: 'ship', alternatives: [alt('Ship.')] });
    expect(r.verdict).toBe('pass');
  });

  it('finds the target inside a carrier phrase', () => {
    const r = gradeAttempt({ target: 'sheep', alternatives: [alt('I say sheep')] });
    expect(r.verdict).toBe('pass');
  });

  it('looks at lower alternatives', () => {
    const r = gradeAttempt({ target: 'shoe', alternatives: [alt('sure'), alt('shoe', 0.2)] });
    expect(r.verdict).toBe('pass');
  });

  it('accepts true homophones', () => {
    expect(gradeAttempt({ target: 'blue', alternatives: [alt('blew')] }).verdict).toBe('pass');
  });

  it('does not accept the other word of a minimal pair', () => {
    const r = gradeAttempt({ target: 'pull', pairWord: 'pool', alternatives: [alt('pool')] });
    expect(r.verdict).toBe('miss');
    expect(r.heardPairWord).toBe(true);
    expect(verdictMessage(r, 'pull', 'pool')).toContain('other word of the pair');
  });

  it('prefers the target over the pair when both appear', () => {
    const r = gradeAttempt({ target: 'pull', pairWord: 'pool', alternatives: [alt('pool'), alt('pull', 0.1)] });
    expect(r.verdict).toBe('pass');
  });

  it('grades a near miss as close or miss by similarity', () => {
    expect(gradeAttempt({ target: 'police', alternatives: [alt('polis')] }).verdict).not.toBe('miss');
    expect(gradeAttempt({ target: 'police', alternatives: [alt('banana')] }).verdict).toBe('miss');
  });

  it('handles multi-word targets', () => {
    expect(gradeAttempt({ target: 'good morning', alternatives: [alt('well good morning')] }).verdict).toBe('pass');
  });

  it('returns miss for empty input', () => {
    expect(gradeAttempt({ target: 'ship', alternatives: [] }).verdict).toBe('miss');
    expect(gradeAttempt({ target: 'ship', alternatives: [alt('  ')] }).verdict).toBe('miss');
  });
});

describe('helpers', () => {
  it('normalizes spoken text', () => {
    expect(normalizeSpoken("  Hello,   World!! ")).toBe('hello world');
  });
  it('classifies thresholds', () => {
    expect(classify(0.85)).toBe('pass');
    expect(classify(0.6)).toBe('close');
    expect(classify(0.59)).toBe('miss');
  });
  it('finds the pair partner in either order', () => {
    const pairs: [string, string][] = [['ship', 'sheep'], ['fit', 'feet']];
    expect(findPairWord(pairs, 'sheep')).toBe('ship');
    expect(findPairWord(pairs, 'ship')).toBe('sheep');
    expect(findPairWord(pairs, 'cat')).toBeNull();
  });
});

describe('spelling helpers', () => {
  it('cleans pattern labels', () => {
    expect(cleanPattern('OO (as in food)')).toBe('oo');
    expect(cleanPattern('u_e')).toBe('u_e');
  });
  it('highlights plain patterns', () => {
    expect(highlightPattern('food', 'oo')).toEqual([
      { text: 'f', hit: false },
      { text: 'oo', hit: true },
      { text: 'd', hit: false },
    ]);
    expect(highlightPattern('tree', 'xx')).toEqual([{ text: 'tree', hit: false }]);
  });
  it('highlights split patterns', () => {
    expect(highlightPattern('rule', 'u_e')).toEqual([
      { text: 'r', hit: false },
      { text: 'u', hit: true },
      { text: 'l', hit: false },
      { text: 'e', hit: true },
    ]);
    expect(highlightPattern('cat', 'u_e')).toEqual([{ text: 'cat', hit: false }]);
  });
  it('picks a question from one side only', () => {
    const own = { symbol: 'uː', words: ['food', 'moon'] };
    const other = { symbol: 'ʊ', words: ['book', 'food'] };
    const q = pickSpellingQuestion(own, other, () => 0);
    expect(q).toEqual({ word: 'moon', answer: 'uː' });
    const q2 = pickSpellingQuestion(own, other, () => 0.9);
    expect(q2?.answer).toBe('ʊ');
    expect(q2?.word).toBe('book');
    expect(pickSpellingQuestion({ symbol: 'a', words: ['x'] }, { symbol: 'b', words: ['x'] })).toBeNull();
  });
});

describe('word gemini', () => {
  it('builds a prompt with the focus sound', () => {
    const p = buildWordCheckPrompt({ target: 'pull', targetSymbol: 'ʊ', contrastSymbol: 'uː', pairWord: 'pool' });
    expect(p).toContain('"pull"');
    expect(p).toContain('/ʊ/');
    expect(p).toContain('/uː/');
    expect(p).toContain('"pool"');
  });
  it('parses fenced JSON', () => {
    const out = parseWordCheckJSON('```json\n{"heard":"Pool","targetSoundOk":false,"confusedWith":"uː","score":41.6,"tip":"Relax your lips."}\n```');
    expect(out).toEqual({
      ok: true,
      report: { heard: 'pool', targetSoundOk: false, confusedWith: 'uː', score: 42, tip: 'Relax your lips.' },
    });
  });
  it('rejects bad replies', () => {
    expect(parseWordCheckJSON('nope').ok).toBe(false);
    expect(parseWordCheckJSON('{"heard":1}').ok).toBe(false);
    expect(parseWordCheckJSON('{bad json}').ok).toBe(false);
  });
  it('clamps score', () => {
    const out = parseWordCheckJSON('{"heard":"a","targetSoundOk":true,"confusedWith":null,"score":250,"tip":""}');
    expect(out.ok && out.report.score).toBe(100);
  });
});
