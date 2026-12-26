// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings as SettingsType, type YtChannelRule } from '../src/common/types';
import { withChannelRule } from '../src/common/youtubeLanguage';
import { ConfirmProvider } from '../src/dashboard/components/ConfirmProvider';
import Settings from '../src/dashboard/components/Settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let stored: SettingsType;
let saves: Partial<SettingsType>[];
let messages: { type: string; [key: string]: unknown }[];

async function save(patch: Partial<SettingsType>) {
  saves.push(patch);
  stored = { ...stored, ...patch };
  render();
  return { ok: true as const, data: stored };
}

// Stands in for App, which hands the stored settings back as the prop.
function render() {
  root.render(createElement(ConfirmProvider, null, createElement(Settings, { settings: stored, decks: [], onSave: save })));
}

class FakeObserver {
  observe() {}
  disconnect() {}
}

const query = <T extends Element>(selector: string) => {
  const el = host.querySelector<T>(selector);
  if (!el) throw new Error(`no element ${selector}`);
  return el;
};
const field = (label: string) => query<HTMLInputElement>(`input[aria-label="${label}"]`);

function type(label: string, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  act(() => {
    setter.call(field(label), value);
    field(label).dispatchEvent(new Event('input', { bubbles: true }));
  });
}

async function submit(label: string) {
  await act(async () => {
    field(label).form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
}

async function click(el: HTMLElement) {
  await act(async () => el.click());
}

function button(text: string, within: ParentNode = document): HTMLButtonElement {
  const found = [...within.querySelectorAll('button')].find(b => b.textContent?.trim() === text);
  if (!found) throw new Error(`no button ${text}`);
  return found;
}

const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

// A change made outside this page, for example with the Block channel button.
function blockOutside(channel: YtChannelRule) {
  stored = { ...stored, ...withChannelRule(stored, channel, 'blocked') };
  act(render);
}

beforeEach(async () => {
  vi.useFakeTimers();
  localStorage.clear();
  saves = [];
  messages = [];
  stored = { ...DEFAULT_SETTINGS, ytEnglishOnly: true };
  vi.stubGlobal('ResizeObserver', FakeObserver);
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test',
      getManifest: () => ({ version: '0.0.0' }),
      getURL: (path: string) => path,
      sendMessage: async (message: { type: string; channel: YtChannelRule; list: 'blocked' | 'allowed' | 'none' }) => {
        messages.push(message);
        if (message.type !== 'yt_set_channel_rule') return { ok: false, error: 'not mocked' };
        stored = { ...stored, ...withChannelRule(stored, message.channel, message.list) };
        render();
        return { ok: true, data: stored };
      },
    },
    extension: { isAllowedFileSchemeAccess: (cb: (ok: boolean) => void) => cb(false) },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => render());
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('YouTube filter settings', () => {
  it('never saves an invalid regex, also not with the global Save button', async () => {
    type('Title regex', '[abc');
    await wait(1000);
    expect(host.textContent).toContain('Not saved. This regex has an error');
    expect(saves).toEqual([]);

    await click(button('Save changes', host));
    expect(saves).toHaveLength(1);
    expect(JSON.stringify(saves)).not.toContain('[abc');
    expect(stored.ytTitlePattern).toBe(DEFAULT_SETTINGS.ytTitlePattern);
    expect(field('Title regex').value).toBe('[abc');
  });

  it('saves a valid regex after a pause and resets it', async () => {
    type('Title regex', '[a');
    type('Title regex', '[ab]');
    await wait(300);
    expect(saves).toEqual([]);
    await wait(200);
    expect(saves).toEqual([{ ytTitlePattern: '[ab]' }]);

    await click(button('Reset', field('Title regex').parentElement!.parentElement!));
    expect(stored.ytTitlePattern).toBe(DEFAULT_SETTINGS.ytTitlePattern);
    expect(field('Title regex').value).toBe(DEFAULT_SETTINGS.ytTitlePattern);
  });

  it('shows channels blocked elsewhere and never writes the old list back', async () => {
    blockOutside({ handle: '@outside', name: 'Outside' });
    expect(host.querySelector('[aria-label="Remove Outside"]')).not.toBeNull();

    await click(query('[aria-label="Cover Vietnamese videos"]'));
    await click(button('Save changes', host));
    await wait(1000);
    expect(saves).toHaveLength(2);
    for (const patch of saves) {
      expect(patch).not.toHaveProperty('ytBlockedChannels');
      expect(patch).not.toHaveProperty('ytAllowedChannels');
    }
    expect(stored.ytBlockedChannels).toEqual([{ handle: '@outside', name: 'Outside' }]);
    expect(stored.ytWatchCover).toBe(false);
  });

  it('does not undo a popup change with the global Save button', async () => {
    stored = { ...stored, ytEnglishOnly: false };
    act(render);
    await click(button('Save changes', host));
    expect(stored.ytEnglishOnly).toBe(false);
  });

  it('adds and removes channels with yt_set_channel_rule', async () => {
    type('Add a blocked channel', 'https://www.youtube.com/@POPSKids/videos');
    await submit('Add a blocked channel');
    expect(messages.at(-1)).toEqual({ type: 'yt_set_channel_rule', channel: { handle: '@POPSKids' }, list: 'blocked' });
    expect(field('Add a blocked channel').value).toBe('');

    await click(query('[aria-label="Remove @POPSKids"]'));
    expect(messages.at(-1)).toMatchObject({ list: 'none' });
    expect(stored.ytBlockedChannels).toEqual([]);
    expect(saves).toEqual([]);
  });

  it('rejects a link that does not name a channel', async () => {
    type('Add an allowed channel', 'https://www.youtube.com/watch?v=abc');
    await submit('Add an allowed channel');
    expect(messages.filter(m => m.type === 'yt_set_channel_rule')).toEqual([]);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('@handle');
  });

  it('keeps the channel lists when all settings are reset', async () => {
    blockOutside({ name: 'Outside' });
    type('Channel regex', '(');
    await click(button('Reset to defaults', host));
    await click(button('Reset', document.querySelector('[role="dialog"]')!));
    await wait(1000);
    expect(stored.ytEnglishOnly).toBe(false);
    expect(stored.ytBlockedChannels).toEqual([{ name: 'Outside' }]);
    expect(field('Channel regex').value).toBe(DEFAULT_SETTINGS.ytChannelPattern);
  });

  it('adds a keyword once', async () => {
    type('Add a keyword', '  xem  thu ');
    await submit('Add a keyword');
    expect(stored.ytVietnameseKeywords.at(-1)).toBe('xem thu');
    type('Add a keyword', 'XEM THU');
    await submit('Add a keyword');
    expect(saves).toHaveLength(1);
  });

  it('explains the result for a sample video', () => {
    const result = () => field('Sample title').closest('div[style*="column"]')!.querySelector('[role="status"]')!.textContent;
    type('Sample title', 'Learn English in 10 minutes');
    expect(result()).toBe('Shown. No rule matches this video.');
    type('Sample title', 'Phim vietsub 2026');
    expect(result()).toContain('Hidden. The title has the keyword "vietsub"');
    blockOutside({ handle: '@kids' });
    type('Sample title', 'Funny cars');
    type('Sample channel', '@Kids');
    expect(result()).toContain('blocked list');
  });
});
