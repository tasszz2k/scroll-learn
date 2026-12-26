// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.youtube.com/"}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../src/common/types';
import * as language from '../src/common/youtubeLanguage';
import { getYtFilterState, startYoutubeLanguage, stopYoutubeLanguage, updateYoutubeLanguage } from '../src/content/youtubeLanguage';
import {
  adItem, channelCard, endCard, endScreenVideo, gridItem, gridMedia, lockup, panelVideo, searchVideo, shortsCard, type YtCard,
} from './helpers/ytCards';

const VI: YtCard = { title: 'Nhạc trẻ hay nhất' };
const EN: YtCard = { title: 'Chess openings explained' };
const on: Settings = { ...DEFAULT_SETTINGS, ytEnglishOnly: true };
const sendMessage = vi.fn();

const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const isHidden = (el: Element) => el.closest('[data-sl-yt-lang="hide"]') !== null;

function page(html: string, subtype = 'home'): HTMLElement {
  document.body.innerHTML =
    `<ytd-page-manager><ytd-browse page-subtype="${subtype}"><ytd-rich-grid-renderer>` +
    `<div id="contents">${html}</div></ytd-rich-grid-renderer></ytd-browse></ytd-page-manager>`;
  return document.getElementById('contents')!;
}

function add(list: Element, html: string): Element {
  list.insertAdjacentHTML('beforeend', html);
  return list.lastElementChild!;
}

function setTitle(card: Element, title: string) {
  card.querySelector('h3 span')!.textContent = title;
}

beforeEach(() => {
  history.replaceState(null, '', '/');
  sendMessage.mockReset();
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
  // jsdom has no media playback.
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
});

afterEach(() => {
  stopYoutubeLanguage();
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('card filter', () => {
  it.each([
    ['grid item with a lockup', gridItem],
    ['grid item with grid media', gridMedia],
    ['related lockup', lockup],
    ['search result', searchVideo],
    ['Shorts card', shortsCard],
    ['playlist panel video', panelVideo],
    ['end screen video', endScreenVideo],
    ['end card', endCard],
  ])('hides a Vietnamese and keeps an English %s', async (_name, build) => {
    const list = page('');
    startYoutubeLanguage(on);
    const viCard = add(list, build(VI));
    await flush();
    // The outermost element carries the mark, so no empty grid cell remains.
    expect(viCard.getAttribute('data-sl-yt-lang')).toBe('hide');
    // One card at a time: YouTube repeats ids, and jsdom's querySelector('#id')
    // misses the second element with the same id. Chrome does not.
    viCard.remove();
    const enCard = add(list, build(EN));
    await flush();
    expect(enCard.hasAttribute('data-sl-yt-lang')).toBe(false);
  });

  it('decides a channel card by its name and leaves ads alone', async () => {
    const list = page('');
    startYoutubeLanguage(on);
    const channel = add(list, channelCard({ channel: 'Báo Nhân Dân' }));
    const ad = add(list, adItem('Quảng cáo'));
    await flush();
    expect(isHidden(channel)).toBe(true);
    expect(ad.hasAttribute('data-sl-yt-lang')).toBe(false);
  });

  it('follows a reused card from Vietnamese to English and back', async () => {
    const list = page(gridItem(VI));
    startYoutubeLanguage(on);
    const card = list.firstElementChild!;
    expect(isHidden(card)).toBe(true);
    setTitle(card, EN.title);
    await flush();
    expect(isHidden(card)).toBe(false);
    setTitle(card, VI.title);
    await flush();
    expect(isHidden(card)).toBe(true);
  });

  it('keeps a card without a title invisible for at most one second', async () => {
    vi.useFakeTimers();
    const list = page(gridItem({ title: '' }) + gridItem({ title: '' }));
    startYoutubeLanguage(on);
    const [late, never] = list.children;
    expect(late.getAttribute('data-sl-yt-lang')).toBe('wait');
    setTitle(late, VI.title);
    await vi.advanceTimersByTimeAsync(0);
    expect(isHidden(late)).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(never.hasAttribute('data-sl-yt-lang')).toBe(false);
  });

  it('checks again when the channel arrives after the title', async () => {
    const list = page(gridItem({ title: 'Morning news', channel: '' }));
    startYoutubeLanguage(on);
    const card = list.firstElementChild!;
    expect(isHidden(card)).toBe(false);
    card.querySelector('yt-content-metadata-view-model span')!.textContent = 'Báo Nhân Dân';
    await flush();
    expect(isHidden(card)).toBe(true);
  });

  it('does not decide an unchanged card again', async () => {
    const decide = vi.fn(() => ({ hide: false, reason: 'none' as const }));
    vi.spyOn(language, 'compileYtMatcher').mockReturnValue({ decide });
    const list = page(gridItem(EN));
    startYoutubeLanguage(on);
    expect(decide).toHaveBeenCalledTimes(1);
    list.querySelector('yt-lockup-view-model')!.append(document.createElement('i'));
    await flush();
    document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
    expect(decide).toHaveBeenCalledTimes(1);
  });

  it('applies changed rules, and restores everything when switched off', () => {
    const list = page(gridItem({ title: 'Best goals', channel: 'Best Football' }) + gridItem(VI));
    startYoutubeLanguage(on);
    const [football, vietnamese] = list.children;
    expect(isHidden(football)).toBe(false);
    updateYoutubeLanguage({ ...on, ytBlockedChannels: [{ name: 'Best Football' }] });
    expect(isHidden(football)).toBe(true);
    updateYoutubeLanguage(on);
    expect(isHidden(football)).toBe(false);
    expect(isHidden(vietnamese)).toBe(true);
    updateYoutubeLanguage({ ...on, ytEnglishOnly: false });
    expect(document.querySelector('[data-sl-yt-lang]')).toBeNull();
    expect(getYtFilterState().active).toBe(false);
  });

  it('does nothing on an ignored URL and starts after leaving it', () => {
    history.replaceState(null, '', '/results?search_query=x');
    const list = page(gridItem(VI));
    startYoutubeLanguage({ ...on, blockerIgnoredUrls: ['youtube.com/results'] });
    expect(isHidden(list.firstElementChild!)).toBe(false);
    history.replaceState(null, '', '/');
    document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
    expect(isHidden(list.firstElementChild!)).toBe(true);
  });

  it.each(['channels', 'playlist', 'history'])('does not filter the %s page', subtype => {
    const list = page(gridItem(VI), subtype);
    startYoutubeLanguage(on);
    expect(isHidden(list.firstElementChild!)).toBe(false);
  });

  it('stops endless loading and continues on request', async () => {
    const list = page('<ytd-continuation-item-renderer></ytd-continuation-item-renderer>');
    startYoutubeLanguage(on);
    for (let i = 0; i < 60; i++) add(list, gridItem({ ...VI, id: `video00${1000 + i}` }));
    await flush();
    const grid = list.parentElement!;
    expect(grid.hasAttribute('data-sl-yt-hold')).toBe(true);
    expect(grid.querySelector('.sl-yt-more')!.textContent).toContain('Hid 60 Vietnamese videos');
    grid.querySelector<HTMLButtonElement>('.sl-yt-more button')!.click();
    expect(grid.hasAttribute('data-sl-yt-hold')).toBe(false);
  });

  it('reports the state for the popup', () => {
    history.replaceState(null, '', '/@testchannel');
    page(gridItem(VI));
    startYoutubeLanguage(on);
    expect(getYtFilterState()).toEqual({ active: true, hiddenCount: 1, channel: { handle: '@testchannel' } });
  });
});

describe('Block channel button', () => {
  const card = gridItem({ title: 'Best goals', channel: 'Best Football', handle: '@bestfootball' });

  function clickBlock(target: Element): MouseEvent {
    target.querySelector('h3')!.dispatchEvent(new Event('pointerover', { bubbles: true }));
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    document.querySelector('.sl-yt-block')!.dispatchEvent(click);
    return click;
  }

  it('hides the channel at once, sends every known field and can undo', async () => {
    const list = page(card + card + gridItem(EN));
    const blocked = { ...on, ytBlockedChannels: [{ handle: '@bestfootball', name: 'Best Football' }] };
    sendMessage.mockResolvedValueOnce({ ok: true, data: blocked }).mockResolvedValueOnce({ ok: true, data: on });
    startYoutubeLanguage(on);
    const opened = vi.fn();
    list.addEventListener('click', opened);

    expect(clickBlock(list.children[0]).defaultPrevented).toBe(true);
    expect(opened).not.toHaveBeenCalled();
    expect([...list.children].map(isHidden)).toEqual([true, true, false]);
    await flush();
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'yt_set_channel_rule', channel: { handle: '@bestfootball', name: 'Best Football' }, list: 'blocked',
    });
    document.querySelector<HTMLButtonElement>('.sl-yt-notice button')!.click();
    await flush();
    expect(sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({ list: 'none' }));
    expect(isHidden(list.children[0])).toBe(false);
  });

  it('restores the cards when the extension context is gone', async () => {
    const list = page(card);
    sendMessage.mockImplementation(() => { throw new Error('Extension context invalidated.'); });
    startYoutubeLanguage(on);
    clickBlock(list.children[0]);
    expect(isHidden(list.children[0])).toBe(true);
    await flush();
    expect(isHidden(list.children[0])).toBe(false);
    expect(document.querySelector('.sl-yt-notice')!.textContent).toContain('Could not block');
  });
});

describe('watch cover', () => {
  const cover = () => document.getElementById('sl-yt-cover');
  const press = (label: string) =>
    [...cover()!.querySelectorAll('button')].find(b => b.textContent === label)!.click();

  // YouTube's event carries the player data of the page it opened.
  function open(id: string, title: string, author = 'Test Channel') {
    history.pushState(null, '', `/watch?v=${id}`);
    finish(id, title, author);
  }
  function finish(id: string, title: string, author = 'Test Channel') {
    const videoDetails = { videoId: id, title, author, channelId: 'UC_test' };
    document.dispatchEvent(new CustomEvent('yt-navigate-finish', { detail: { response: { playerResponse: { videoDetails } } } }));
  }

  beforeEach(() => {
    document.body.innerHTML =
      '<div id="masthead-container"><input></div>' +
      '<ytd-page-manager><div id="movie_player"><video></video></div></ytd-page-manager>';
    startYoutubeLanguage(on);
  });

  it('covers a Vietnamese video, pauses it again on play, and leaves on navigation', () => {
    open('video_vi_01', VI.title);
    expect(cover()!.getAttribute('role')).toBe('dialog');
    expect(cover()!.textContent).toContain('Reason: the title has');
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    document.querySelector('video')!.dispatchEvent(new Event('play'));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    open('video_en_01', EN.title);
    expect(cover()).toBeNull();
    expect(document.querySelector('ytd-page-manager')!.hasAttribute('inert')).toBe(false);
  });

  it('ignores data of another video', () => {
    history.pushState(null, '', '/watch?v=video_en_02');
    finish('video_vi_02', VI.title);
    expect(cover()).toBeNull();
  });

  it('remembers Watch once for that video only, and covers the autoplay video', () => {
    open('video_vi_03', VI.title);
    press('Watch once');
    expect(cover()).toBeNull();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    open('video_vi_04', VI.title);
    expect(cover()).not.toBeNull();
    open('video_vi_03', VI.title);
    expect(cover()).toBeNull();
  });

  it('allows the channel, and covers again when saving fails', async () => {
    open('video_vi_05', VI.title);
    sendMessage.mockResolvedValueOnce({ ok: false, error: 'x' });
    press('Always allow this channel');
    expect(cover()).toBeNull();
    await flush();
    expect(cover()).not.toBeNull();
    sendMessage.mockResolvedValueOnce({ ok: true, data: { ...on, ytAllowedChannels: [{ id: 'UC_test' }] } });
    press('Always allow this channel');
    await flush();
    expect(cover()).toBeNull();
    expect(sendMessage).toHaveBeenLastCalledWith(expect.objectContaining({ list: 'allowed' }));
  });

  it('does not take the focus from the search bar', () => {
    const input = document.querySelector('input')!;
    input.focus();
    open('video_vi_06', VI.title);
    expect(document.activeElement).toBe(input);
  });

  it('stays away when the cover setting is off', () => {
    updateYoutubeLanguage({ ...on, ytWatchCover: false });
    open('video_vi_07', VI.title);
    expect(cover()).toBeNull();
  });
});
