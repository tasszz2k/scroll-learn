import { describe, expect, it } from 'vitest';
import { gradeAttempt } from '../src/common/pronGrade';
import {
  applyBrowserCheck,
  buildLocalGrade,
  CLOSE_WORD_PROB,
  PASS_WORD_PROB,
  type SentenceScoreLike,
} from '../src/common/pronScorer/verdict';

function sentence(
  word: { text: string; prob: number; omitted?: boolean; phones?: { ipa: string; prob: number }[] },
): SentenceScoreLike {
  return {
    prob: 0.9,
    words: [
      { text: 'I', prob: 0.99, phones: [{ ipa: 'aɪ', prob: 0.99 }] },
      { text: 'say', prob: 0.98, phones: [{ ipa: 's', prob: 0.98 }, { ipa: 'eɪ', prob: 0.97 }] },
      { text: word.text, prob: word.prob, omitted: word.omitted, phones: word.phones ?? [] },
    ],
  };
}

describe('buildLocalGrade', () => {
  it('passes a clear word with no weak phone', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({
        text: 'ship',
        prob: 0.82,
        phones: [{ ipa: 'ʃ', prob: 0.9 }, { ipa: 'ɪ', prob: 0.8 }, { ipa: 'p', prob: 0.85 }],
      }),
    });
    expect(r.grade.verdict).toBe('pass');
    expect(r.grade.heard).toBe('ship');
    expect(r.grade.similarity).toBe(0.82);
    expect(r.grade.heardPairWord).toBe(false);
    expect(r.weakest).toBeNull();
    expect(r.tip).toBeUndefined();
    expect(r.phones).toHaveLength(3);
  });

  it('downgrades to close when one phone is very weak', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({
        text: 'ship',
        prob: 0.6,
        phones: [{ ipa: 'ʃ', prob: 0.2 }, { ipa: 'ɪ', prob: 0.8 }],
      }),
    });
    expect(r.grade.verdict).toBe('close');
    expect(r.weakest).toEqual({ ipa: 'ʃ', prob: 0.2 });
    expect(r.tip).toBe('Weak sound: /ʃ/. Say it again slowly.');
  });

  it('is close between the close and pass thresholds', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({ text: 'ship', prob: CLOSE_WORD_PROB + 0.05, phones: [{ ipa: 'ɪ', prob: 0.45 }] }),
    });
    expect(r.grade.verdict).toBe('close');
    expect(r.weakest?.ipa).toBe('ɪ');
  });

  it('is a miss below the close threshold', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({ text: 'ship', prob: 0.1, phones: [{ ipa: 'ɪ', prob: 0.1 }] }),
    });
    expect(r.grade.verdict).toBe('miss');
    expect(r.grade.heard).toBe('ship');
  });

  it('passes a low word score when every sound is strong', () => {
    const r = buildLocalGrade({
      target: 'sheep',
      targetResult: sentence({
        text: 'sheep',
        prob: 0.25,
        phones: [{ ipa: 'ʃ', prob: 0.98 }, { ipa: 'i', prob: 0.99 }, { ipa: 'p', prob: 0.72 }],
      }),
    });
    expect(r.grade.verdict).toBe('pass');
  });

  it('does not rescue a low word score when one sound is weak', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({
        text: 'ship',
        prob: 0.25,
        phones: [{ ipa: 'ʃ', prob: 0.96 }, { ipa: 'ɪ', prob: 0.87 }, { ipa: 'p', prob: 0.44 }],
      }),
    });
    expect(r.grade.verdict).toBe('miss');
  });

  it('is a miss when the word is omitted, even with a high prob', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({ text: 'ship', prob: PASS_WORD_PROB + 0.3, omitted: true, phones: [] }),
    });
    expect(r.grade.verdict).toBe('miss');
    expect(r.tip).toMatch(/not heard/);
  });

  it('flags the pair word, caps at close and names it in the tip', () => {
    const r = buildLocalGrade({
      target: 'ship',
      pairWord: 'sheep',
      targetResult: sentence({
        text: 'ship',
        prob: 0.55,
        phones: [{ ipa: 'ʃ', prob: 0.8 }, { ipa: 'ɪ', prob: 0.5 }],
      }),
      pairResult: sentence({ text: 'sheep', prob: 0.85, phones: [{ ipa: 'iː', prob: 0.9 }] }),
    });
    expect(r.grade.heardPairWord).toBe(true);
    expect(r.grade.verdict).toBe('close');
    expect(r.grade.heard).toBe('sheep');
    expect(r.tip).toBe('This sounded closer to "sheep".');
  });

  it('shows the pair word as heard on a miss when the pair wins', () => {
    const r = buildLocalGrade({
      target: 'ship',
      pairWord: 'sheep',
      targetResult: sentence({ text: 'ship', prob: 0.1, phones: [{ ipa: 'ɪ', prob: 0.1 }] }),
      pairResult: sentence({ text: 'sheep', prob: 0.8, phones: [] }),
    });
    expect(r.grade.verdict).toBe('miss');
    expect(r.grade.heardPairWord).toBe(true);
    expect(r.grade.heard).toBe('sheep');
  });

  it('flags a pair word that wins by a small gap', () => {
    const r = buildLocalGrade({
      target: 'ship',
      pairWord: 'sheep',
      targetResult: sentence({ text: 'ship', prob: 0.7, phones: [{ ipa: 'ɪ', prob: 0.7 }] }),
      pairResult: sentence({ text: 'sheep', prob: 0.8, phones: [] }),
    });
    expect(r.grade.heardPairWord).toBe(true);
    expect(r.grade.verdict).toBe('close');
  });

  it('passes when the target scores higher than the pair word', () => {
    const r = buildLocalGrade({
      target: 'sit',
      pairWord: 'seat',
      targetResult: sentence({ text: 'sit', prob: 0.94, phones: [{ ipa: 'ɪ', prob: 1 }] }),
      pairResult: sentence({ text: 'seat', prob: 0.57, phones: [] }),
    });
    expect(r.grade.heardPairWord).toBe(false);
    expect(r.grade.verdict).toBe('pass');
  });

  it('handles a word with no phones', () => {
    const r = buildLocalGrade({
      target: 'ship',
      targetResult: sentence({ text: 'ship', prob: 0.7, phones: [] }),
    });
    expect(r.grade.verdict).toBe('pass');
    expect(r.phones).toEqual([]);
    expect(r.weakest).toBeNull();
  });

  it('picks the last word, matching by text and falling back to the last', () => {
    const matched = buildLocalGrade({
      target: 'Say',
      targetResult: {
        prob: 0.5,
        words: [
          { text: 'say', prob: 0.2, phones: [] },
          { text: 'say', prob: 0.9, phones: [] },
          { text: 'extra', prob: 0.1, phones: [] },
        ],
      },
    });
    expect(matched.wordProb).toBe(0.9);

    const fallback = buildLocalGrade({
      target: 'ship',
      targetResult: {
        prob: 0.5,
        words: [
          { text: 'i', prob: 0.99, phones: [] },
          { text: 'say', prob: 0.99, phones: [] },
          { text: 'shipp', prob: 0.65, phones: [] },
        ],
      },
    });
    expect(fallback.wordProb).toBe(0.65);
  });

  it('returns a miss when the result has no words', () => {
    const r = buildLocalGrade({ target: 'ship', targetResult: { prob: 0, words: [] } });
    expect(r.grade.verdict).toBe('miss');
    expect(r.wordProb).toBe(0);
  });
});

describe('applyBrowserCheck', () => {
  const local = { verdict: 'pass' as const, heard: 'sit', similarity: 0.95, heardPairWord: false };

  it('caps a pass when the browser engine heard the pair word', () => {
    const browser = { verdict: 'miss' as const, heard: 'I say seat', similarity: 0.7, heardPairWord: true };
    expect(applyBrowserCheck(local, browser)).toEqual({
      verdict: 'close', heard: 'I say seat', similarity: 0.95, heardPairWord: true,
    });
  });

  it('fails a word that is only spelled like the target, whatever the sound score', () => {
    const browser = gradeAttempt({ target: 'sit', pairWord: 'seat', alternatives: [{ transcript: 'I say shit', confidence: 1 }] });
    for (const verdict of ['pass', 'close'] as const) {
      const r = applyBrowserCheck({ ...local, verdict }, browser);
      expect(r.verdict).toBe('miss');
      expect(r.heard).toBe('I say shit');
      expect(r.heardPairWord).toBe(false);
    }
  });

  it('fails a pass when the browser did not hear the target word', () => {
    const browser = { verdict: 'miss' as const, heard: 'I say set', similarity: 0.3, heardPairWord: false };
    expect(applyBrowserCheck(local, browser)).toEqual({
      verdict: 'miss', heard: 'I say set', similarity: 0.95, heardPairWord: false,
    });
  });

  it('ignores a transcript that holds only the carrier words', () => {
    for (const heard of ['I say', 'Say', 'i say.']) {
      expect(applyBrowserCheck(local, { verdict: 'miss', heard, similarity: 0.3, heardPairWord: false })).toBe(local);
    }
  });

  it('keeps the local pass when the browser agrees or heard nothing', () => {
    const browser = { verdict: 'pass' as const, heard: 'I say sit', similarity: 1, heardPairWord: false };
    expect(applyBrowserCheck(local, browser)).toBe(local);
    expect(applyBrowserCheck(local, null)).toBe(local);
  });
});
