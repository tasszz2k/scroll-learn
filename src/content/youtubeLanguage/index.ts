/**
 * YouTube "English only" filter: hides Vietnamese video cards and covers a
 * Vietnamese video that is opened anyway. Started from blockerBoot.ts at
 * document_start. Separate from blocker.ts, which never looks at a hidden
 * element again, while YouTube reuses its cards for other videos.
 */

import type { Settings, YtChannelList, YtChannelRule } from '../../common/types';
import { isUrlIgnored } from '../../common/urlIgnore';
import { compileYtMatcher, withChannelRule, ytChannelMatches, type YtMatcher } from '../../common/youtubeLanguage';
import { createBlockButton } from './blockButton';
import { channelFromPath, isInFilteredPlace, readCard, unitOf } from './cards';
import { createCover } from './cover';
import { countHidden, createCardFilter } from './filter';
import { channelOnPage, forgetVideos, learnFromNavigation, rememberVideo } from './videoInfo';

export interface YtFilterState {
  // The filter runs on this page (switched on, and the URL is not ignored).
  active: boolean;
  hiddenCount: number;
  channel: YtChannelRule | null;
}

let settings: Settings | null = null;
// Rules that are applied here but not confirmed by the background yet.
let pendingRules: { channel: YtChannelRule; list: YtChannelList }[] = [];
let matcher: YtMatcher | null = null;
let rulesKey = '';
let running = false;
let watchingUrl = false;

const filter = createCardFilter({
  onHidden: (videoId, info) => rememberVideo(videoId, info, false),
});

const cover = createCover({
  decide: info => matcher?.decide(info) ?? { hide: false, reason: 'none' },
  hasAllowedChannels: () => effectiveSettings()!.ytAllowedChannels.length > 0,
  allow: channel => setChannelRule(channel, 'allowed'),
});

// Undo gives back what the click changed, which can be an "allowed" entry.
const listBeforeBlock = new WeakMap<YtChannelRule, YtChannelList>();
const blockButton = createBlockButton({
  block: channel => {
    const info = { title: '', channelId: channel.id, channelHandle: channel.handle, channelName: channel.name };
    const wasAllowed = settings?.ytAllowedChannels.some(rule => ytChannelMatches(rule, info));
    listBeforeBlock.set(channel, wasAllowed ? 'allowed' : 'none');
    return setChannelRule(channel, 'blocked');
  },
  undo: channel => setChannelRule(channel, listBeforeBlock.get(channel) ?? 'none'),
});

function isYouTube(): boolean {
  return window.location.hostname === 'www.youtube.com';
}

function effectiveSettings(): Settings | null {
  if (!settings) return null;
  return pendingRules.reduce<Settings>((s, { channel, list }) => ({ ...s, ...withChannelRule(s, channel, list) }), settings);
}

function shouldRun(): boolean {
  return (
    !!settings?.ytEnglishOnly &&
    !isUrlIgnored(settings.blockerIgnoredUrls ?? [], window.location.hostname, window.location.pathname)
  );
}

function sync() {
  const current = effectiveSettings();
  if (!current) return;
  watchUrl(current.ytEnglishOnly);
  if (!shouldRun()) {
    stopFilter();
    return;
  }

  // Most settings writes have nothing to do with this filter.
  const key = JSON.stringify([
    current.ytTitlePattern,
    current.ytChannelPattern,
    current.ytVietnameseKeywords,
    current.ytBlockedChannels,
    current.ytAllowedChannels,
    current.ytFilterDebug,
    current.hideYouTubeShorts,
  ]);
  if (!running || key !== rulesKey) {
    rulesKey = key;
    matcher = compileYtMatcher(current);
    const options = { debug: current.ytFilterDebug, shortsHidden: current.hideYouTubeShorts };
    if (running) {
      filter.update(matcher, options);
    } else {
      running = true;
      filter.start(matcher, options);
      blockButton.start();
      document.addEventListener('click', rememberClickedCard, true);
    }
  }
  if (current.ytWatchCover) {
    cover.start();
    cover.refresh();
  } else {
    cover.stop();
  }
}

function stopFilter() {
  if (!running) return;
  running = false;
  cover.stop();
  blockButton.stop();
  filter.stop();
  document.removeEventListener('click', rememberClickedCard, true);
}

// The opened video starts to play before YouTube names it. The card that was
// clicked already names it.
function rememberClickedCard(event: Event) {
  const unit = event.target instanceof Element ? unitOf(event.target) : null;
  const read = unit && readCard(unit);
  if (!unit || !read?.videoId || !read.info.title) return;
  // Cards on a channel page show no channel, so the first text there is
  // something else (the view count). The URL names the channel instead.
  const { handle, id } = channelFromPath(window.location.pathname);
  const info = isInFilteredPlace(unit)
    ? read.info
    : { title: read.info.title, channelHandle: handle, channelId: id };
  rememberVideo(read.videoId, info, false);
}

// YouTube calls pushState in the page world, which this world cannot patch.
// The Navigation API reports it at once, and YouTube's own events follow when
// the new page data is there.
function watchUrl(on: boolean) {
  if (on === watchingUrl) return;
  watchingUrl = on;
  const navigation = (window as Window & { navigation?: EventTarget }).navigation;
  const method = on ? 'addEventListener' : 'removeEventListener';
  navigation?.[method]('currententrychange', sync);
  window[method]('popstate', sync);
  document[method]('yt-page-data-fetched', onPageData, true);
  document[method]('yt-navigate-finish', onNavigated, true);
}

function onPageData(event: Event) {
  if (!running) return;
  learnFromNavigation(event);
  cover.refresh();
}

function onNavigated(event: Event) {
  sync();
  if (!running) return;
  learnFromNavigation(event);
  filter.navigated();
  cover.navigated();
}

// Applies the rule on this page first and saves it second, so the click has an
// immediate result. When saving fails, the rule is taken back.
async function setChannelRule(channel: YtChannelRule, list: YtChannelList): Promise<boolean> {
  const rule = { channel, list };
  pendingRules.push(rule);
  sync();
  let saved: Settings | null = null;
  try {
    // From a resolved promise, because sendMessage throws synchronously once
    // the extension was reloaded.
    const response = await Promise.resolve().then(() =>
      chrome.runtime.sendMessage({ type: 'yt_set_channel_rule', channel, list }),
    );
    if (response?.ok && response.data) saved = response.data as Settings;
  } catch {
    // The caller tells the user.
  }
  pendingRules = pendingRules.filter(entry => entry !== rule);
  if (saved) settings = saved;
  sync();
  return saved !== null;
}

export function startYoutubeLanguage(initial: Settings) {
  if (!isYouTube()) return;
  settings = initial;
  sync();
}

export function updateYoutubeLanguage(next: Settings) {
  startYoutubeLanguage(next);
}

export function stopYoutubeLanguage() {
  stopFilter();
  watchUrl(false);
  settings = null;
  pendingRules = [];
  rulesKey = '';
  forgetVideos();
}

export function getYtFilterState(): YtFilterState {
  if (!isYouTube()) return { active: false, hiddenCount: 0, channel: null };
  return { active: running, hiddenCount: running ? countHidden() : 0, channel: channelOnPage() };
}
