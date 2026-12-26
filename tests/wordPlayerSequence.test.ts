// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useWordPlayer, type WordPlayer } from '../src/dashboard/components/shadow/ipa/useWordPlayer';

const played: { word: string; end: () => void }[] = [];
vi.mock('../src/common/pronAudio/playWord', () => ({
  playWord: (word: string, opts: { onEnd?: () => void }) => {
    played.push({ word, end: () => opts.onEnd?.() });
    return { stop: () => undefined };
  },
}));

let player: WordPlayer;
function Probe({ onRender }: { onRender: (value: WordPlayer) => void }) {
  onRender(useWordPlayer());
  return null;
}

describe('useWordPlayer.playEach', () => {
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    played.length = 0;
    act(() => createRoot(document.createElement('div')).render(createElement(Probe, { onRender: (value: WordPlayer) => { player = value; } })));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays the next word only after the one before ends', () => {
    act(() => { player.playEach(['word', 'ward'], 600); vi.advanceTimersByTime(600); });
    act(() => { vi.advanceTimersByTime(5000); });
    expect(played.map((p) => p.word)).toEqual(['word']);
    act(() => { played[0].end(); vi.advanceTimersByTime(600); });
    expect(played.map((p) => p.word)).toEqual(['word', 'ward']);
  });

  it('stops the run when another word is played', () => {
    act(() => { player.playEach(['word', 'ward'], 600); vi.advanceTimersByTime(600); });
    act(() => { player.play('next'); });
    act(() => { played[0].end(); vi.advanceTimersByTime(600); });
    expect(played.map((p) => p.word)).toEqual(['word', 'next']);
  });
});
