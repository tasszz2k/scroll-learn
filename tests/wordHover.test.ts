// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isChromeText, wordAt } from '../src/dashboard/components/shadow/wordAt';

describe('wordAt', () => {
  it('finds the word around the offset', () => {
    expect(wordAt('a famous word', 4)).toEqual({ word: 'famous', start: 2, end: 8 });
  });

  it('keeps an inner apostrophe', () => {
    expect(wordAt("I don't know", 6)?.word).toBe("don't");
  });

  it('ignores spaces, single letters and punctuation', () => {
    expect(wordAt('tuba, tuber', 5)).toBeNull();
    expect(wordAt('a b', 0)).toBeNull();
  });

  it('ignores Vietnamese words and IPA', () => {
    expect(wordAt('người', 1)).toBeNull();
    expect(wordAt('/ˈfeɪməs/', 3)).toBeNull();
  });
});

describe('isChromeText', () => {
  const inside = (html: string) => {
    document.body.innerHTML = html;
    return isChromeText(document.querySelector('i')!);
  };

  it('skips buttons, labels and eyebrows', () => {
    expect(inside('<button><i>Play</i></button>')).toBe(true);
    expect(inside('<div class="eyebrow"><i>Try any word</i></div>')).toBe(true);
    expect(inside('<label><i>Words</i></label>')).toBe(true);
  });

  it('keeps plain text and marked word controls', () => {
    expect(inside('<div><i>ship</i></div>')).toBe(false);
    expect(inside('<button data-word-hint><i>ship</i></button>')).toBe(false);
    expect(inside('<label><span data-word-hint><i>ship</i></span></label>')).toBe(false);
  });
});
