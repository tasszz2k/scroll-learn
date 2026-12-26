import { describe, expect, it } from 'vitest';
import {
  backspace,
  boxesToWords,
  emptyBoxes,
  gradeDictation,
  gradeWords,
  groupTokens,
  hasAnswer,
  moveCursor,
  setCursor,
  shuffle,
  tokenizeSentence,
  typeChar,
  typeText,
} from '../src/dashboard/components/shadow/ipa/dictation';
import { SENTENCES } from '../src/dashboard/components/shadow/ipa/content/sentences';

describe('tokenizeSentence', () => {
  it('splits words and keeps punctuation as fixed tokens', () => {
    const t = tokenizeSentence('Speak slowly, please.');
    expect(t.map((x) => x.kind)).toEqual(['word', 'word', 'punct', 'word', 'punct']);
    expect(t[2]).toEqual({ kind: 'punct', text: ',' });
  });

  it('keeps an apostrophe word as one group without an apostrophe box', () => {
    const [, , w] = tokenizeSentence("This is isn't it?");
    expect(w).toMatchObject({ kind: 'word', letters: ['i', 's', 'n', 't'] });
  });

  it('gives every bundled sentence at least one word', () => {
    for (const list of Object.values(SENTENCES)) {
      for (const s of list) {
        expect(tokenizeSentence(s).some((t) => t.kind === 'word')).toBe(true);
      }
    }
  });
});

describe('groupTokens', () => {
  it('attaches punctuation to the word before it', () => {
    const g = groupTokens(tokenizeSentence('Speak slowly, please.'));
    expect(g.map((x) => x.text)).toEqual(['Speak', 'slowly', 'please']);
    expect(g[1].trail).toBe(',');
    expect(g[2].trail).toBe('.');
  });

  it('keeps leading punctuation on the first word', () => {
    expect(groupTokens(tokenizeSentence('"Hi" he said.'))[0].lead).toBe('"');
  });
});

describe('gradeDictation', () => {
  it('ignores case and punctuation', () => {
    expect(gradeDictation('He missed his piano lesson.', 'he missed his piano lesson').allCorrect).toBe(true);
  });

  it('accepts an apostrophe or none', () => {
    expect(gradeDictation("Isn't it big?", 'isnt it big').allCorrect).toBe(true);
    expect(gradeDictation("Isn't it big?", "isn't it big").allCorrect).toBe(true);
  });

  it('marks the wrong word only', () => {
    const r = gradeDictation('Six big ships sit.', 'six bag ships sit');
    expect(r.words.map((w) => w.correct)).toEqual([true, false, true, true]);
    expect(r.correctCount).toBe(3);
    expect(r.allCorrect).toBe(false);
  });

  it('fails on a missing word and on an extra word', () => {
    expect(gradeDictation('Six big ships.', 'six big').allCorrect).toBe(false);
    const extra = gradeDictation('Six big ships.', 'six big ships now');
    expect(extra.extra).toEqual(['now']);
    expect(extra.allCorrect).toBe(false);
  });

  it('does not accept a near miss', () => {
    expect(gradeDictation('The ship sails.', 'the sheep sails').allCorrect).toBe(false);
  });
});

describe('box editor', () => {
  const tokens = tokenizeSentence('Big ship.');
  const fresh = () => emptyBoxes(tokens);

  it('starts empty with the cursor on the first box', () => {
    const b = fresh();
    expect(b.rows).toEqual([['', '', ''], ['', '', '', '']]);
    expect([b.word, b.pos]).toEqual([0, 0]);
  });

  it('types forward and jumps to the next word when one is full', () => {
    const b = typeText(fresh(), 'big');
    expect(boxesToWords(b)).toEqual(['big', '']);
    expect([b.word, b.pos]).toEqual([1, 0]);
  });

  it('does not skip a word on the space after an automatic jump', () => {
    const b = typeText(fresh(), 'big ship');
    expect(boxesToWords(b)).toEqual(['big', 'ship']);
  });

  it('a space inside a word skips to the next word', () => {
    const b = typeText(fresh(), 'b ship');
    expect(boxesToWords(b)).toEqual(['b', 'ship']);
  });

  it('replaces the letter under the cursor instead of appending', () => {
    let b = typeText(fresh(), 'big shop');
    b = setCursor(b, 1, 2);
    b = typeChar(b, 'i');
    expect(boxesToWords(b)).toEqual(['big', 'ship']);
    expect([b.word, b.pos]).toEqual([1, 3]);
  });

  it('ignores a click outside the boxes', () => {
    const b = fresh();
    expect(setCursor(b, 5, 0)).toBe(b);
    expect(setCursor(b, 0, 9)).toBe(b);
  });

  it('backspace clears a filled box in place', () => {
    let b = typeText(fresh(), 'big');
    b = setCursor(b, 0, 1);
    b = backspace(b);
    expect(boxesToWords(b)).toEqual(['bg', '']);
    expect(b.rows[0]).toEqual(['b', '', 'g']);
    expect([b.word, b.pos]).toEqual([0, 1]);
  });

  it('backspace on an empty box steps back, across words too', () => {
    let b = typeText(fresh(), 'big');
    b = backspace(b);
    expect(boxesToWords(b)).toEqual(['bi', '']);
    expect([b.word, b.pos]).toEqual([0, 2]);
  });

  it('backspace at the very start does nothing', () => {
    const b = fresh();
    expect(backspace(b)).toBe(b);
  });

  it('moves the cursor across words and stops at the ends', () => {
    let b = setCursor(fresh(), 0, 2);
    b = moveCursor(b, 1);
    expect([b.word, b.pos]).toEqual([1, 0]);
    b = moveCursor(b, -1);
    expect([b.word, b.pos]).toEqual([0, 2]);
    expect(moveCursor(fresh(), -1).pos).toBe(0);
    const end = moveCursor(setCursor(fresh(), 1, 3), 1);
    expect([end.word, end.pos]).toEqual([1, 3]);
  });

  it('ignores punctuation and reports whether anything was typed', () => {
    expect(hasAnswer(typeText(fresh(), '.,!'))).toBe(false);
    expect(hasAnswer(typeText(fresh(), 'b'))).toBe(true);
  });
});

describe('gradeWords', () => {
  it('keeps positions when a middle word is empty', () => {
    const r = gradeWords('Big red ship.', ['big', '', 'ship']);
    expect(r.words.map((w) => w.correct)).toEqual([true, false, true]);
    expect(r.extra).toEqual([]);
  });
});

describe('shuffle', () => {
  it('keeps all items and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});
