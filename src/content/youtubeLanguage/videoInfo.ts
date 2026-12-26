// What is known about each video, keyed by video id. Keying by id is what
// keeps data of the previous video from covering the next one: YouTube
// changes the URL up to a second before it replaces the title on the page.

import type { YtChannelRule } from '../../common/types';
import type { YtVideoInfo } from '../../common/youtubeLanguage';
import { channelFromPath, videoIdFromUrl } from './cards';

const MAX_VIDEOS = 500;

export interface KnownVideo {
  info: YtVideoInfo;
  // True when YouTube's own player data gave it. That data holds the original
  // title, while a card or the page can show a translated one.
  sure: boolean;
}

const known = new Map<string, KnownVideo>();

export function knownVideo(id: string): KnownVideo | undefined {
  return known.get(id);
}

export function rememberVideo(id: string, info: YtVideoInfo, sure: boolean): void {
  if (!sure && known.get(id)?.sure) return;
  known.delete(id);
  known.set(id, { info, sure });
  if (known.size > MAX_VIDEOS) known.delete(known.keys().next().value!);
}

export function forgetVideos(): void {
  known.clear();
}

export function videoIdFromLocation(): string | null {
  const { pathname, search } = window.location;
  if (pathname === '/watch') return new URLSearchParams(search).get('v');
  return pathname.startsWith('/shorts/') ? (videoIdFromUrl(pathname) ?? null) : null;
}

export function isShortsPage(): boolean {
  return window.location.pathname.startsWith('/shorts/');
}

interface PlayerResponse {
  videoDetails?: { videoId?: unknown; title?: unknown; author?: unknown; channelId?: unknown };
  microformat?: { playerMicroformatRenderer?: { ownerProfileUrl?: unknown } };
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined);

function rememberPlayerResponse(response: PlayerResponse | undefined): void {
  const details = response?.videoDetails;
  const id = text(details?.videoId);
  const title = text(details?.title);
  if (!details || !id || !title) return;
  const owner = text(response?.microformat?.playerMicroformatRenderer?.ownerProfileUrl);
  rememberVideo(
    id,
    {
      title,
      channelName: text(details.author),
      channelId: text(details.channelId),
      channelHandle: owner ? channelFromPath(owner.replace(/^https?:\/\/[^/]+/, '')).handle : undefined,
    },
    true,
  );
}

// yt-page-data-fetched and yt-navigate-finish carry the player data of the new
// page. Chrome copies the whole detail into this world on each read (a few
// ms), so it is read once, and only when the video is not known yet.
export function learnFromNavigation(event: Event): void {
  const id = videoIdFromLocation();
  if (!id || known.get(id)?.sure) return;
  try {
    const detail = (event as CustomEvent).detail as {
      pageData?: { playerResponse?: PlayerResponse };
      response?: { playerResponse?: PlayerResponse };
    } | null;
    rememberPlayerResponse(detail?.pageData?.playerResponse ?? detail?.response?.playerResponse);
  } catch {
    // A detail that cannot be copied leaves the page fallback.
  }
}

// On a full page load the video starts before YouTube's first navigation
// event, but the same data is already in an inline script.
export function learnFromInitialScript(): void {
  const id = videoIdFromLocation();
  if (!id || known.get(id)?.sure) return;
  for (const script of document.scripts) {
    if (script.src) continue;
    const source = script.textContent ?? '';
    if (!source.startsWith('var ytInitialPlayerResponse')) continue;
    const details = jsonObjectAfter(source, '"videoDetails":') as PlayerResponse['videoDetails'];
    const owner = /"ownerProfileUrl":"([^"]+)"/.exec(source)?.[1].replace(/\\u0026/g, '&').replace(/\\\//g, '/');
    rememberPlayerResponse({
      videoDetails: details,
      microformat: { playerMicroformatRenderer: { ownerProfileUrl: owner } },
    });
    return;
  }
}

function jsonObjectAfter(source: string, key: string): unknown {
  const start = source.indexOf('{', source.indexOf(key));
  if (!source.includes(key) || start < 0) return undefined;
  let depth = 0;
  let inString = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(source.slice(start, i + 1));
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

// The Shorts player names its video before the URL changes. Link and title
// change together there, so the pair is safe to use.
export function readShortsPlayer(): { id: string; title: string } | null {
  const link = document.querySelector('#shorts-player .ytp-title-link');
  const id = videoIdFromUrl(link?.getAttribute('href') ?? '');
  const title = link?.textContent?.trim();
  return id && title ? { id, title } : null;
}

// Fallback for the day YouTube stops sending the data in its events.
export function learnFromPage(id: string): void {
  if (known.get(id)?.sure || videoIdFromLocation() !== id) return;
  if (isShortsPage()) {
    const player = readShortsPlayer();
    const link = document.querySelector('yt-reel-channel-bar-view-model a[href^="/@"]');
    if (player?.id !== id || !link) return;
    rememberVideo(id, { title: player.title, ...asInfo(channelFromPath(link.getAttribute('href')!)) }, true);
    return;
  }
  const page = document.querySelector(`ytd-watch-flexy[video-id="${CSS.escape(id)}"]`);
  const title = page?.querySelector('ytd-watch-metadata #title h1')?.textContent?.trim();
  const channel = page?.querySelector('ytd-watch-metadata #owner ytd-channel-name a');
  if (!title || !channel) return;
  const rule = channelFromPath(channel.getAttribute('href') ?? '');
  rememberVideo(id, { title, channelName: channel.textContent?.trim(), ...asInfo(rule) }, true);
}

function asInfo(rule: YtChannelRule): Pick<YtVideoInfo, 'channelId' | 'channelHandle'> {
  return { channelId: rule.id, channelHandle: rule.handle };
}

export function channelOf(info: YtVideoInfo): YtChannelRule | null {
  const { channelId: id, channelHandle: handle, channelName: name } = info;
  if (!id && !handle && !name) return null;
  return { ...(id && { id }), ...(handle && { handle }), ...(name && { name }) };
}

// The channel of the page the user looks at: the video's channel, or the
// channel page itself.
export function channelOnPage(): YtChannelRule | null {
  const id = videoIdFromLocation();
  if (id) {
    learnFromPage(id);
    const video = known.get(id);
    return video ? channelOf(video.info) : null;
  }
  const rule = channelFromPath(window.location.pathname);
  if (!rule.id && !rule.handle) return null;
  const name = document
    .querySelector('ytd-browse[page-subtype="channels"]:not([hidden]) yt-page-header-renderer h1')
    ?.textContent?.trim();
  return { ...rule, ...(name && { name }) };
}
