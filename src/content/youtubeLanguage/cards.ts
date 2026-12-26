// Finds YouTube video cards and reads their title and channel. Read-only and
// layout-free, so it is safe to call from a MutationObserver callback.
//
// Selectors were confirmed on rendered pages (Dec 2026): home, hashtag, search,
// related list, playlist panel, end screen, Shorts shelves.

import type { YtChannelRule } from '../../common/types';
import type { YtVideoInfo } from '../../common/youtubeLanguage';

const PLAYER_CARD_SEL = [
  '.ytp-modern-videowall-still',
  '.ytp-videowall-still',
  '.ytp-ce-video',
  '.ytp-ce-playlist',
  // Only the "Up next" picture and title. The Cancel button beside it stays.
  '.ytp-autonav-endscreen-link-container',
].join(',');

// Cards nest (a grid item holds a lockup, a v2 Shorts lockup holds a v1), so
// always resolve a match to the outermost one with unitOf().
export const UNIT_SEL = [
  'ytd-rich-item-renderer',
  'yt-lockup-view-model',
  'ytd-video-renderer',
  'ytm-shorts-lockup-view-model-v2',
  'ytm-shorts-lockup-view-model',
  'ytd-playlist-panel-video-wrapper-renderer',
  'ytd-playlist-panel-video-renderer',
  'ytd-channel-renderer',
  // Older cards. YouTube still ships them to some accounts.
  'ytd-compact-video-renderer',
  'ytd-grid-video-renderer',
  'ytd-compact-radio-renderer',
  'ytd-compact-playlist-renderer',
  'ytd-radio-renderer',
  'ytd-playlist-renderer',
  'ytd-reel-item-renderer',
  PLAYER_CARD_SEL,
].join(',');

// Ads are not recommendations and carry no normal title, so they are left as
// they are.
const AD_SEL = 'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, feed-ad-metadata-view-model';

// YouTube keeps one <ytd-browse> per page type in the document and only hides
// it, so the card's own container decides, not the URL. The URL already names
// the next page while the old cards are still on screen.
const FILTERED_BROWSE = new Set([
  'home',
  'subscriptions',
  'hashtag-landing-page',
  'trending',
  'explore',
  'news',
]);

const TITLE_SELS = [
  '#video-title',
  '.ytLockupMetadataViewModelTitle',
  '.shortsLockupViewModelHostMetadataTitle',
  '.ytp-modern-videowall-still-info-title, .ytp-videowall-still-info-title, .ytp-ce-video-title, .ytp-ce-playlist-title, .ytp-autonav-endscreen-upnext-title',
  // YouTube renames its generated classes. The heading element stays.
  'h3',
];

const CHANNEL_SELS = [
  'ytd-channel-name #text',
  '#byline',
  // The first span of a lockup's metadata is the channel on every page this
  // filter covers. Class names are avoided because YouTube renames them.
  'yt-content-metadata-view-model span',
  '#attributed-channel-name',
  '.ytp-modern-videowall-still-info-author, .ytp-videowall-still-info-author, .ytp-autonav-endscreen-upnext-author',
];

const CHANNEL_LINK_SEL = 'a[href^="/@"], a[href^="/channel/"]';
const VIDEO_LINK_SEL = 'a[href*="/watch?"], a[href*="/shorts/"]';

export interface CardRead {
  info: YtVideoInfo;
  videoId?: string;
  isChannelCard: boolean;
}

export function unitOf(el: Element): Element | null {
  let unit = el.closest(UNIT_SEL);
  for (;;) {
    const outer = unit?.parentElement?.closest(UNIT_SEL);
    if (!outer) return unit;
    unit = outer;
  }
}

// The same answer as unitOf() for the many records of one mutation batch. A new
// card reports a hundred nested nodes, and climbing to <html> from each of them
// costs more than reading the card, so every element is tested only once.
export function createUnitLookup(): (el: Element) => Element | null {
  const known = new Map<Element, Element | null>();
  return el => {
    const path: Element[] = [];
    let unit: Element | null = null;
    for (let current: Element | null = el; current; current = current.parentElement) {
      const hit = known.get(current);
      if (hit !== undefined) {
        unit = hit;
        break;
      }
      path.push(current);
    }
    // From the top down, so the outermost card wins.
    for (let i = path.length - 1; i >= 0; i--) {
      if (!unit && path[i].matches(UNIT_SEL)) unit = path[i];
      known.set(path[i], unit);
    }
    return unit;
  };
}

export function isInFilteredPlace(unit: Element): boolean {
  const browse = unit.closest('ytd-browse');
  return !browse || FILTERED_BROWSE.has(browse.getAttribute('page-subtype') ?? '');
}

function firstText(unit: Element, selectors: string[]): string {
  for (const selector of selectors) {
    const el = unit.querySelector(selector);
    const text = el && (el.textContent?.trim() || el.getAttribute('title')?.trim());
    if (text) return text;
  }
  return '';
}

export function videoIdFromUrl(url: string): string | undefined {
  return /(?:[?&]v=|\/shorts\/)([\w-]{6,})/.exec(url)?.[1];
}

export function channelFromPath(path: string): YtChannelRule {
  const [first = '', second = ''] = path.split(/[?#]/)[0].split('/').filter(Boolean);
  if (first.startsWith('@')) {
    try {
      return { handle: decodeURIComponent(first) };
    } catch {
      return { handle: first };
    }
  }
  return first === 'channel' && second ? { id: second } : {};
}

// Null for cards the filter must leave alone.
export function readCard(unit: Element): CardRead | null {
  if (unit.closest(AD_SEL) || unit.querySelector(AD_SEL)) return null;

  // A channel card has no video title. Its name alone decides.
  const isChannelCard = unit.tagName === 'YTD-CHANNEL-RENDERER';
  const link = unit.querySelector(CHANNEL_LINK_SEL)?.getAttribute('href');
  const channel = link ? channelFromPath(link) : {};
  const videoLink = unit.matches('a[href]') ? unit : unit.querySelector(VIDEO_LINK_SEL);
  return {
    info: {
      title: isChannelCard ? '' : firstText(unit, TITLE_SELS),
      channelName: firstText(unit, CHANNEL_SELS) || undefined,
      channelHandle: channel.handle,
      channelId: channel.id,
    },
    videoId: videoIdFromUrl(videoLink?.getAttribute('href') ?? ''),
    isChannelCard,
  };
}

// The channel behind a card, for "Block channel". Null when the card does not
// name one channel: Shorts cards show none, and a Mix lists several artists.
export function cardChannel(unit: Element): YtChannelRule | null {
  if (unit.closest('.html5-video-player')) return null;
  const read = readCard(unit);
  if (!read) return null;
  const { channelName: name, channelHandle: handle, channelId: id } = read.info;
  if (!handle && !id && (!name || isMix(unit))) return null;
  return { ...(id && { id }), ...(handle && { handle }), ...(name && { name }) };
}

// A plain video can also link to its own "RD..." list, so the stacked
// thumbnail is needed to tell a Mix card from it.
function isMix(unit: Element): boolean {
  if (/RADIO-RENDERER$/.test(unit.tagName)) return true;
  return (
    unit.querySelector('yt-collection-thumbnail-view-model') !== null &&
    unit.querySelector('a[href*="list=RD"]') !== null
  );
}
