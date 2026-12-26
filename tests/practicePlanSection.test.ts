// @vitest-environment jsdom
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

const play = vi.fn();
vi.mock('../src/dashboard/components/shadow/ipa/useWordPlayer', () => ({
  useWordPlayer: () => ({ play }),
}));
vi.mock('../src/common/shadowPronHistory', () => ({
  getAllPronCheckHistory: async () => [],
  clearAllPronCheckHistory: vi.fn(),
}));
vi.mock('../src/dashboard/hooks/useConfirm', () => ({ useConfirm: () => vi.fn() }));
vi.mock('../src/common/pronAudio/ipaSources', () => ({ lookupIpa: async () => ({ main: null, others: [] }) }));
vi.mock('../src/dashboard/components/shadow/ipa/useIpaProgress', () => ({
  useIpaProgress: () => ({
    // 95% correct: not a weak sound, but the word is still missed.
    progress: {
      'ɜː': {
        correct: 80,
        total: 83,
        lastSeen: 1,
        missedWords: [{ word: 'word', picked: 'ward', count: 3, lastMissedAt: 1, rightInRow: 0 }],
      },
    },
  }),
}));

import ShadowPracticePlanSection from '../src/dashboard/components/shadow/ShadowPracticePlanSection';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ShadowPracticePlanSection', () => {
  it('lists missed words of a sound that is above the weak threshold', async () => {
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: { onChanged: { addListener: vi.fn(), removeListener: vi.fn() } },
    };
    const host = document.createElement('div');
    const root = createRoot(host);
    const onDrillPhoneme = vi.fn();
    await act(async () => {
      root.render(createElement(ShadowPracticePlanSection, { onDrillPhoneme }));
    });
    expect(host.textContent).toContain('Missed words (1)');
    expect(host.textContent).toContain('ward');
    expect(host.textContent).toContain('3x');
    const listen = [...host.querySelectorAll('button')].find(b => b.textContent === 'Listen')!;
    act(() => listen.click());
    expect(play).toHaveBeenCalledWith('word');
    expect(onDrillPhoneme).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
