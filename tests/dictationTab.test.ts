// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Phoneme } from '../src/dashboard/components/shadow/ipa/phonemes';

const play = vi.fn();
vi.mock('../src/dashboard/components/shadow/ipa/useSentenceVoice', () => ({
  useSentenceVoice: () => ({
    providerId: 'web-speech',
    setProviderId: vi.fn(),
    enableKokoroLocal: false,
    cached: { 'elevenlabs-api': 0, 'kokoro-api': 0, 'kokoro-local': 0 },
    available: { 'elevenlabs-api': true, 'kokoro-api': true, 'kokoro-local': true, 'web-speech': true },
    status: { kind: 'idle' },
    play,
    stop: vi.fn(),
  }),
}));
vi.mock('../src/dashboard/components/shadow/ipa/SentenceEnginePicker', () => ({
  default: () => null,
}));
vi.mock('../src/dashboard/components/shadow/ipa/SpeakAttempt', () => ({
  default: ({ target, onFirstResult }: { target: string; onFirstResult?: (pass: boolean) => void }) =>
    createElement('button', { onClick: () => onFirstResult?.(true) }, `speak:${target}`),
}));

import DictationTab from '../src/dashboard/components/shadow/ipa/DictationTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const done = vi.fn();
const spoken = vi.fn();
const phoneme = { symbol: 'ɪ', mouthHint: 'short tip', sentences: ['Big ship.'] } as unknown as Phoneme;

let host: HTMLDivElement;
let root: Root;

function input(): HTMLInputElement {
  return host.querySelector('input') as HTMLInputElement;
}

function type(value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(input(), value);
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function press(init: KeyboardEventInit) {
  act(() => {
    input().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
  });
}

function boxes(): HTMLElement[] {
  return [...host.querySelectorAll<HTMLElement>('.sl-dict-box')];
}

function clickBox(i: number) {
  act(() => boxes()[i].click());
}

function letters(): string {
  return boxes().map((b) => b.textContent || '.').join('');
}

function click(label: string) {
  const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
  if (!btn) throw new Error(`no button ${label}`);
  act(() => btn.click());
}

beforeEach(() => {
  localStorage.clear();
  play.mockClear();
  done.mockClear();
  spoken.mockClear();
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(createElement(DictationTab, { phoneme, onSentenceDone: done, onSentenceSpoken: spoken })));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('DictationTab', () => {
  it('plays the sentence on load', () => {
    expect(play).toHaveBeenCalledWith('Big ship.', 0.9, expect.any(Function));
  });

  it('jumps to the next word when the boxes are full', () => {
    type('big');
    expect(letters()).toBe('big....');
    expect(boxes()[3].className).toContain('sl-dict-caret');
  });

  it('marks only the box under the cursor as the focus box', () => {
    expect(host.querySelectorAll('.sl-dict-caret')).toHaveLength(1);
    expect(boxes()[0].className).toContain('sl-dict-caret');
  });

  it('moves the cursor to a clicked box and replaces that letter', () => {
    type('big shop');
    clickBox(5);
    type('i');
    expect(letters()).toBe('bigship');
    expect(host.querySelectorAll('.sl-dict-caret')).toHaveLength(1);
    expect(boxes()[6].className).toContain('sl-dict-caret');
  });

  it('edits a letter with Backspace and the arrow keys', () => {
    type('big');
    clickBox(1);
    press({ key: 'Backspace' });
    expect(letters()).toBe('b.g....');
    press({ key: 'ArrowRight' });
    expect(boxes()[2].className).toContain('sl-dict-caret');
    press({ key: 'ArrowLeft' });
    press({ key: 'ArrowLeft' });
    expect(boxes()[0].className).toContain('sl-dict-caret');
  });

  it('accepts a right answer on the first try', () => {
    type('big ship');
    click('Check answer');
    expect(host.textContent).toContain('Correct.');
    click('See results');
    expect(host.textContent).toContain('1 of 1 correct');
    expect(host.textContent).toContain('First try: 1');
  });

  it('reports a first-try sentence as correct and a retry as not', () => {
    type('big ship');
    click('Check answer');
    expect(done).toHaveBeenLastCalledWith(true);
  });

  it('allows one retry, then counts a retry success', () => {
    type('big shop');
    click('Check answer');
    expect(host.textContent).toContain('Fix the red words');
    clickBox(5);
    type('i');
    click('Check answer');
    expect(host.textContent).toContain('Correct on the retry.');
    expect(done).toHaveBeenLastCalledWith(false);
  });

  it('marks the sentence missed after a second wrong answer', () => {
    type('big shop');
    click('Check answer');
    clickBox(5);
    type('e');
    click('Check answer');
    expect(host.textContent).toContain('Not this time');
    click('See results');
    expect(host.textContent).toContain('0 of 1 correct');
    expect(host.textContent).toContain('Review these');
  });

  it('keeps Check disabled while the input is empty', () => {
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Check answer')) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('replays at normal and slow speed with the up and down arrows', () => {
    play.mockClear();
    press({ key: 'ArrowUp' });
    expect(play).toHaveBeenLastCalledWith('Big ship.', 0.9);
    press({ key: 'ArrowDown' });
    expect(play).toHaveBeenLastCalledWith('Big ship.', 0.6);
  });

  it('keeps the arrow keys working after focus leaves the input', () => {
    play.mockClear();
    const replay = [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Replay')) as HTMLButtonElement;
    replay.focus();
    const ev = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
    act(() => {
      replay.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
    expect(play).toHaveBeenLastCalledWith('Big ship.', 0.6);
  });

  it('types plain r and s into the answer instead of replaying', () => {
    play.mockClear();
    type('rs');
    expect(letters()).toBe('rs.....');
    expect(play).not.toHaveBeenCalled();
  });

  it('toggles first letters with Alt+H', () => {
    const btn = () => [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith('First letters'))!;
    expect(btn().getAttribute('aria-pressed')).toBe('false');
    press({ key: '\u02d9', code: 'KeyH', altKey: true });
    expect(btn().getAttribute('aria-pressed')).toBe('true');
  });

  it('closes the tip with Alt+T', () => {
    expect(host.textContent).toContain('short tip');
    press({ key: '\u2020', code: 'KeyT', altKey: true });
    expect(host.textContent).not.toContain('short tip');
  });

  it('checks and moves on with Enter', () => {
    type('big ship');
    press({ key: 'Enter' });
    expect(host.textContent).toContain('Correct.');
    press({ key: 'Enter' });
    expect(host.textContent).toContain('Set complete');
    expect(document.activeElement?.textContent).toContain('Practice again');
  });

  it('labels every control with its shortcut', () => {
    const text = host.textContent ?? '';
    for (const key of ['\u2191', '\u2193', 'Alt+H', 'Alt+T', 'Enter']) {
      expect(text).toContain(key);
    }
  });

  it('offers a speaking check after the sentence is checked', () => {
    expect(host.textContent).not.toContain('speak:');
    type('big ship');
    press({ key: 'Enter' });
    expect(host.textContent).toContain('speak:Big ship.');
    expect(document.activeElement).not.toBe(input());
  });

  it('counts speaking once per sentence, also after a reopen', () => {
    type('big ship');
    press({ key: 'Enter' });
    click('speak:');
    expect(spoken).toHaveBeenCalledWith(true);
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(createElement(DictationTab, { phoneme, onSentenceSpoken: spoken })));
    click('speak:');
    expect(spoken).toHaveBeenCalledTimes(1);
  });

  it('restores the typed letters and the checked state after a reopen', () => {
    type('big');
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(createElement(DictationTab, { phoneme, onSentenceDone: done })));
    expect(letters()).toBe('big....');

    type('ship');
    press({ key: 'Enter' });
    done.mockClear();
    act(() => root.unmount());
    root = createRoot(host);
    act(() => root.render(createElement(DictationTab, { phoneme, onSentenceDone: done })));
    expect(host.textContent).toContain('Correct.');
    expect(done).not.toHaveBeenCalled();
  });
});
