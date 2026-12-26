import { describe, expect, it } from 'vitest';
import { sentenceIpaText, sentenceWords } from '../src/dashboard/components/shadow/ipa/sentenceIpa';

describe('sentenceWords', () => {
  it('drops punctuation and lower-cases', () => {
    expect(sentenceWords('She sees a sheep by the tree.')).toEqual(['she', 'sees', 'a', 'sheep', 'by', 'the', 'tree']);
  });

  it('keeps apostrophes inside words', () => {
    expect(sentenceWords("Don't leave, it\u2019s late!")).toEqual(["don't", 'leave', "it's", 'late']);
  });
});

describe('sentenceIpaText', () => {
  it('joins IPA in word order with placeholders', () => {
    const ipa = { she: 'ʃiː', sees: undefined, tree: null };
    expect(sentenceIpaText(['she', 'sees', 'tree'], ipa)).toBe('ʃiː ... ?');
  });
});
