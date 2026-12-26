// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useWordPlayer, type WordPlayer } from '../src/dashboard/components/shadow/ipa/useWordPlayer';

const playWord = vi.fn<(word: string, opts: { prefer?: string }) => { stop: () => void }>(() => ({ stop: () => {} }));
vi.mock('../src/common/pronAudio/playWord', () => ({
  playWord: (word: string, opts: { prefer?: string }) => playWord(word, opts),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('sound source memory', () => {
  it('reuses the picked source for the same sound only, after a remount', () => {
    let player!: WordPlayer;
    function Probe({ sound }: { sound: string }) {
      // eslint-disable-next-line react-hooks/globals
      player = useWordPlayer(sound);
      return null;
    }
    const mount = (sound: string) => {
      const root = createRoot(document.createElement('div'));
      act(() => root.render(createElement(Probe, { sound })));
      return root;
    };
    const lastPrefer = () => playWord.mock.lastCall?.[1].prefer;

    const first = mount('e');
    act(() => player.play('men', 'oxford'));
    act(() => first.unmount());

    mount('e');
    act(() => player.play('bed'));
    expect(lastPrefer()).toBe('oxford');

    mount('i');
    act(() => player.play('sit'));
    expect(lastPrefer()).toBeUndefined();
  });
});
