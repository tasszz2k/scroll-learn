// @vitest-environment jsdom
import { createElement, act, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useExerciseKeys, type KeyMap } from '../src/dashboard/components/shadow/ipa/useExerciseKeys';
import { PHONEMES, PHONEME_BY_SYMBOL } from '../src/dashboard/components/shadow/ipa/phonemes';

const play = vi.fn();
const recordAnswer = vi.hoisted(() => vi.fn());
vi.mock('../src/dashboard/components/shadow/ipa/useWordPlayer', () => ({
  useWordPlayer: () => ({ word: null, source: null, credit: null, missed: null, play, playEach: vi.fn(), stop: vi.fn() }),
}));
vi.mock('../src/dashboard/components/shadow/ipa/useIpaProgress', () => ({
  useIpaProgress: () => ({
    progress: {},
    recordAnswer,
    getWeakPhonemes: () => [],
    pickWeightedPhoneme: (candidates: string[]) => candidates[0],
    totalAnswers: 0,
  }),
}));
vi.mock('../src/common/storage', async (original) => ({
  ...(await original<typeof import('../src/common/storage')>()),
  getIpaCustomWords: () => Promise.resolve([]),
}));
vi.mock('../src/dashboard/components/shadow/ipa/WordSoundNote', () => ({ default: () => null }));
vi.mock('../src/dashboard/components/shadow/ipa/WordIpaLine', () => ({ default: () => null }));
vi.mock('../src/dashboard/components/shadow/ipa/useWordIpa', () => ({
  useWordIpa: () => ({}),
  formatIpa: (v: string | null | undefined) => v ?? '',
}));

import IpaDrill from '../src/dashboard/components/shadow/ipa/IpaDrill';
import SpellingTab from '../src/dashboard/components/shadow/ipa/SpellingTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

function Probe({ map, enabled = true }: { map: KeyMap; enabled?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useExerciseKeys(ref, map, enabled);
  // Plain ref prop. The lint rule misreads createElement as a render-time ref read.
  // eslint-disable-next-line react-hooks/refs
  return createElement('div', { ref }, createElement('input', { id: 'field' }), createElement('button', { id: 'btn' }, 'b'));
}

function key(init: KeyboardEventInit, target: EventTarget = document.body): KeyboardEvent {
  const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(ev);
  });
  return ev;
}

beforeEach(() => {
  play.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('useExerciseKeys', () => {
  it('runs the mapped action, case-insensitively, and blocks the default', () => {
    const r = vi.fn();
    act(() => root.render(createElement(Probe, { map: { r } })));
    const ev = key({ key: 'R' });
    expect(r).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(true);
  });

  it('leaves unmapped keys and undefined entries alone', () => {
    const r = vi.fn();
    act(() => root.render(createElement(Probe, { map: { r, n: undefined } })));
    expect(key({ key: 'n' }).defaultPrevented).toBe(false);
    expect(key({ key: 'x' }).defaultPrevented).toBe(false);
    expect(key({ key: 'constructor' }).defaultPrevented).toBe(false);
    expect(r).not.toHaveBeenCalled();
  });

  it('ignores typing in a field, held keys and modifier chords', () => {
    const r = vi.fn();
    act(() => root.render(createElement(Probe, { map: { r } })));
    key({ key: 'r' }, host.querySelector('#field')!);
    key({ key: 'r', repeat: true });
    key({ key: 'r', ctrlKey: true });
    key({ key: 'r', altKey: true });
    key({ key: 'r', metaKey: true });
    expect(r).not.toHaveBeenCalled();
  });

  it('does nothing when disabled', () => {
    const r = vi.fn();
    act(() => root.render(createElement(Probe, { map: { r }, enabled: false })));
    key({ key: 'r' });
    expect(r).not.toHaveBeenCalled();
  });

  it('uses the latest map without rebinding', () => {
    const a = vi.fn();
    const b = vi.fn();
    act(() => root.render(createElement(Probe, { map: { r: a } })));
    act(() => root.render(createElement(Probe, { map: { r: b } })));
    key({ key: 'r' });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('cancels the Space keyup on a button only when Space is mapped', () => {
    act(() => root.render(createElement(Probe, { map: { ' ': vi.fn() } })));
    const up = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      host.querySelector('#btn')!.dispatchEvent(up);
    });
    expect(up.defaultPrevented).toBe(true);
    act(() => root.render(createElement(Probe, { map: {} })));
    const up2 = new KeyboardEvent('keyup', { key: ' ', bubbles: true, cancelable: true });
    act(() => {
      host.querySelector('#btn')!.dispatchEvent(up2);
    });
    expect(up2.defaultPrevented).toBe(false);
  });

  it('keeps Shift+arrow apart from the plain arrow, and Shift+letter on the letter', () => {
    const plain = vi.fn();
    const shifted = vi.fn();
    const letter = vi.fn();
    act(() => root.render(createElement(Probe, { map: { arrowleft: plain, 'shift+arrowleft': shifted, r: letter } })));
    key({ key: 'ArrowLeft' });
    key({ key: 'ArrowLeft', shiftKey: true });
    key({ key: 'R', shiftKey: true });
    expect(plain).toHaveBeenCalledTimes(1);
    expect(shifted).toHaveBeenCalledTimes(1);
    expect(letter).toHaveBeenCalledTimes(1);
  });

  it('lets only the exercise inside an open modal react', () => {
    const outside = vi.fn();
    const inside = vi.fn();
    const modal = document.createElement('div');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    document.body.appendChild(modal);
    const modalRoot = createRoot(modal);
    act(() => {
      root.render(createElement(Probe, { map: { r: outside } }));
      modalRoot.render(createElement(Probe, { map: { r: inside } }));
    });
    key({ key: 'r' });
    expect(outside).not.toHaveBeenCalled();
    expect(inside).toHaveBeenCalledTimes(1);
    act(() => modalRoot.unmount());
    modal.remove();
    key({ key: 'r' });
    expect(outside).toHaveBeenCalledTimes(1);
  });
});

describe('SpellingTab keyboard', () => {
  const phoneme = PHONEMES.find(
    (p) => (p.spellingPatterns?.length ?? 0) > 1 && p.contrastWith && PHONEME_BY_SYMBOL[p.contrastWith],
  )!;
  const text = () => host.textContent ?? '';
  const selectedChip = () =>
    [...host.querySelectorAll('button')].findIndex((b) => b.className.includes('btn-clay'));

  beforeEach(() => {
    act(() => root.render(createElement(SpellingTab, { phoneme })));
  });

  it('starts the quiz with Enter and labels the keys', () => {
    expect(text()).toContain('Start quiz');
    key({ key: 'Enter' });
    expect(text()).toContain('Listen');
    expect(text()).toContain('\u2190');
    expect(text()).toContain('\u2192');
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('does not use letter keys, so they stay free for typing', () => {
    key({ key: 'n' });
    key({ key: 'r' });
    expect(text()).toContain('Start quiz');
    expect(play).not.toHaveBeenCalled();
  });

  it('listens again with Up and Space before an answer', () => {
    key({ key: 'Enter' });
    play.mockClear();
    key({ key: 'ArrowUp' });
    key({ key: ' ' });
    expect(play).toHaveBeenCalledTimes(2);
  });

  it('answers with the left arrow, then Enter moves to the next word', () => {
    key({ key: 'Enter' });
    key({ key: 'ArrowLeft' });
    expect(text()).toMatch(/Correct\.|Not quite/);
    play.mockClear();
    key({ key: 'Enter' });
    expect(text()).not.toMatch(/Correct\.|Not quite/);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('sends the quiz word and the picked sound with a wrong answer', () => {
    recordAnswer.mockClear();
    key({ key: 'Enter' });
    key({ key: 'ArrowLeft' });
    expect(recordAnswer).toHaveBeenCalledTimes(1);
    const [sym, , heard] = recordAnswer.mock.calls[0];
    expect(sym).toBe(phoneme.symbol);
    expect(heard.word).toBeTruthy();
    expect(heard.picked).toBe(`/${phoneme.symbol}/`);
  });

  it('answers with the right arrow and with the digits', () => {
    key({ key: 'Enter' });
    key({ key: 'ArrowRight' });
    expect(text()).toMatch(/Correct\.|Not quite/);
    key({ key: ' ' });
    key({ key: '2' });
    expect(text()).toMatch(/Correct\.|Not quite/);
  });

  it('ignores a second answer key after the first', () => {
    key({ key: 'Enter' });
    key({ key: 'ArrowLeft' });
    const first = text();
    key({ key: 'ArrowRight' });
    expect(text()).toBe(first);
  });

  it('switches the spelling pattern with Shift+arrows only', () => {
    const before = selectedChip();
    key({ key: 'ArrowRight' });
    expect(selectedChip()).toBe(before);
    key({ key: 'ArrowRight', shiftKey: true });
    expect(selectedChip()).toBe(before + 1);
    key({ key: 'ArrowLeft', shiftKey: true });
    expect(selectedChip()).toBe(before);
  });
});

describe('IpaDrill keyboard', () => {
  const phoneme = PHONEMES.find((p) => p.minimalPairs.length > 0)!;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    act(() => root.render(createElement(IpaDrill, { focusPhoneme: phoneme.symbol })));
    act(() => {
      vi.runAllTimers();
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sends the played word and the picked word with a wrong answer', () => {
    const [left, right] = phoneme.minimalPairs[0];
    recordAnswer.mockClear();
    // Math.random is 0, so the left word plays; key 2 picks the right one.
    key({ key: '2' });
    expect(recordAnswer).toHaveBeenCalledTimes(1);
    expect(recordAnswer).toHaveBeenCalledWith(phoneme.symbol, false, { word: left, picked: right });
  });

  it('replays each word of the pair with 1 and 2 after the answer', () => {
    const [left, right] = phoneme.minimalPairs[0];
    key({ key: '1' });
    play.mockClear();
    key({ key: '1' });
    key({ key: '2' });
    key({ key: 'ArrowRight' });
    expect(play.mock.calls.map((c) => c[0])).toEqual([left, right, right]);
  });
});
