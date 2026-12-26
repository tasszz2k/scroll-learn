// @vitest-environment jsdom
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings, type YtChannelList, type YtChannelRule } from '../src/common/types';
import { withChannelRule } from '../src/common/youtubeLanguage';
import YouTubeFilter from '../src/popup/YouTubeFilter';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let stored: Settings;
let tabUrl: string;
let askPage: () => Promise<unknown>;

function Harness() {
  const [settings, setSettings] = useState(stored);
  return createElement(YouTubeFilter, { settings, onSettings: setSettings });
}

type Sent =
  | { type: 'set_settings'; settings: Partial<Settings> }
  | { type: 'yt_set_channel_rule'; channel: YtChannelRule; list: YtChannelList };

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

async function open() {
  // Finding the tab comes first; the first page read is timed from there.
  await act(async () => root.render(createElement(Harness)));
  await wait(10);
}

async function click(text: string) {
  const btn = [...host.querySelectorAll('button')].find(b => b.textContent === text || b.getAttribute('aria-label') === text);
  if (!btn) throw new Error(`no button ${text}`);
  await act(async () => btn.click());
}

beforeEach(() => {
  vi.useFakeTimers();
  stored = { ...DEFAULT_SETTINGS, ytEnglishOnly: true };
  tabUrl = 'https://www.youtube.com/watch?v=abc';
  askPage = async () => ({ active: true, hiddenCount: 7, channel: { id: 'UC1', name: 'Best Football' } });
  vi.stubGlobal('chrome', {
    tabs: {
      query: async () => [{ id: 5, url: tabUrl }],
      sendMessage: () => askPage(),
    },
    runtime: {
      sendMessage: async (message: Sent) => {
        const patch = message.type === 'set_settings' ? message.settings : withChannelRule(stored, message.channel, message.list);
        stored = { ...stored, ...patch };
        return { ok: true, data: stored };
      },
    },
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('YouTubeFilter popup section', () => {
  it('stays empty on other YouTube hosts', async () => {
    tabUrl = 'https://music.youtube.com/';
    await open();
    expect(host.innerHTML).toBe('');
  });

  it('shows the count, then blocks, allows and undoes the channel', async () => {
    await open();
    expect(host.textContent).toContain('7 hidden on this page');
    expect(host.textContent).toContain('Best Football');

    await click('Block');
    expect(stored.ytBlockedChannels).toHaveLength(1);
    expect(host.textContent).toContain('Blocked.');

    await click('Allow');
    expect(stored.ytBlockedChannels).toEqual([]);
    expect(stored.ytAllowedChannels).toHaveLength(1);

    await click('Undo allow');
    expect(stored.ytAllowedChannels).toEqual([]);
    expect(host.textContent).toContain('Not on a list.');
  });

  it('reads the page again after a change', async () => {
    await open();
    await wait(2000);
    askPage = async () => ({ active: true, hiddenCount: 9, channel: null });
    await click('Block');
    await wait(400);
    expect(host.textContent).toContain('9 hidden on this page');
    expect(host.textContent).not.toContain('Best Football');
  });

  it.each([
    ['rejects', async () => { throw new Error('Receiving end does not exist'); }],
    ['answers nothing', async () => undefined],
  ])('keeps only the switch when the page %s', async (_case, answer) => {
    askPage = answer;
    await open();
    expect(host.textContent).toContain('English only');
    expect(host.textContent).not.toContain('hidden on this page');
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('[role="alert"]')).toBeNull();

    await click('English only');
    expect(stored.ytEnglishOnly).toBe(false);
  });
});
