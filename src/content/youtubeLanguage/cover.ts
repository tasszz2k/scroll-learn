// Covers the watch page and the Shorts player when the open video is
// Vietnamese, and keeps the video paused under the cover.

import type { YtChannelRule } from '../../common/types';
import type { YtDecision, YtVideoInfo } from '../../common/youtubeLanguage';
import {
  channelOf,
  isShortsPage,
  knownVideo,
  learnFromInitialScript,
  learnFromPage,
  readShortsPlayer,
  rememberVideo,
  videoIdFromLocation,
} from './videoInfo';

const STYLE_ID = 'sl-yt-cover-style';
const COVER_ID = 'sl-yt-cover';
// The page shows the new title some hundred ms after the navigation event.
const PAGE_RETRY_MS = [400, 1200, 3000];
const SHORT_AHEAD_MS = 2000;

const CSS = `
#${COVER_ID} {
  /* Below YouTube's top bar (z-index 2020), so search and its suggestions stay usable. */
  position: fixed; z-index: 2010; inset: var(--ytd-masthead-height, 56px) 0 0 0;
  display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box;
  overflow: auto; overscroll-behavior: contain;
  background: #ffffff; color: #0f0f0f; font: 16px/24px Roboto, Arial, sans-serif;
}
html[dark] #${COVER_ID} { background: #0f0f0f; color: #f1f1f1; }
#${COVER_ID} .sl-yt-cover-box { max-width: 520px; text-align: center; }
#${COVER_ID} h2 { margin: 0 0 8px; font-size: 24px; line-height: 32px; font-weight: 700; }
#${COVER_ID} p { margin: 0 0 8px; overflow-wrap: anywhere; }
#${COVER_ID} .sl-yt-cover-video { opacity: 0.75; font-size: 14px; line-height: 20px; }
#${COVER_ID} .sl-yt-cover-row { display: flex; justify-content: center; flex-wrap: wrap; gap: 12px; margin: 24px 0 12px; }
#${COVER_ID} button {
  border: 0; border-radius: 18px; height: 36px; padding: 0 16px; cursor: pointer;
  background: rgba(0, 0, 0, 0.05); color: inherit; font: 500 14px/36px Roboto, Arial, sans-serif;
}
#${COVER_ID} button:hover { background: rgba(0, 0, 0, 0.1); }
html[dark] #${COVER_ID} button { background: rgba(255, 255, 255, 0.1); }
html[dark] #${COVER_ID} button:hover { background: rgba(255, 255, 255, 0.2); }
#${COVER_ID} button.sl-yt-primary, #${COVER_ID} button.sl-yt-primary:hover { background: #0f0f0f; color: #ffffff; }
html[dark] #${COVER_ID} button.sl-yt-primary, html[dark] #${COVER_ID} button.sl-yt-primary:hover { background: #f1f1f1; color: #0f0f0f; }
#${COVER_ID} button:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }
`;

export interface CoverDeps {
  decide(info: YtVideoInfo): YtDecision;
  // Early knowledge without a channel name cannot show that the user allowed
  // the channel, so it is used only when there is no such list.
  hasAllowedChannels(): boolean;
  allow(channel: YtChannelRule): Promise<boolean>;
}

export interface Cover {
  start(): void;
  stop(): void;
  // Decide again: new URL, new knowledge or new rules.
  refresh(): void;
  navigated(): void;
}

function reasonText(decision: YtDecision): string {
  const match = decision.match ?? '';
  switch (decision.reason) {
    case 'blocked-channel':
      return `Reason: you blocked the channel ${match}`;
    case 'channel-pattern':
      return `Reason: the channel name has "${match}"`;
    case 'keyword':
      return `Reason: the title has the words "${match}"`;
    default:
      return `Reason: the title has "${match}"`;
  }
}

export function createCover(deps: CoverDeps): Cover {
  let running = false;
  let coveredId: string | null = null;
  let cover: HTMLElement | null = null;
  // Set for the moment in which the Shorts player already plays the next
  // Short while the URL still names the last one.
  let shortAhead: { id: string; urlId: string | null } | null = null;
  let shortAheadTimer: ReturnType<typeof setTimeout> | null = null;
  let retryTimers: ReturnType<typeof setTimeout>[] = [];
  const watchOnce = new Set<string>();

  function currentId(): string | null {
    const urlId = videoIdFromLocation();
    if (shortAhead && (shortAhead.urlId !== urlId || !isShortsPage())) shortAhead = null;
    return shortAhead?.id ?? urlId;
  }

  function mainVideo(): HTMLVideoElement | null {
    return document.querySelector(isShortsPage() ? '#shorts-player video' : '#movie_player video');
  }

  function pauseAll() {
    for (const video of document.querySelectorAll('video')) if (!video.paused) video.pause();
  }

  function refresh() {
    if (!running) return;
    const id = currentId();
    const video = id && !watchOnce.has(id) ? knownVideo(id) : undefined;
    const usable = video && (video.sure || video.info.channelName || !deps.hasAllowedChannels());
    const decision = usable ? deps.decide(video.info) : null;
    if (id && video && decision?.hide) show(id, video.info, decision);
    else hide(id !== null && id === coveredId);
  }

  function show(id: string, info: YtVideoInfo, decision: YtDecision) {
    pauseAll();
    // A cover outside the full screen element would not be visible.
    leaveFullscreen();
    if (cover && coveredId === id) return;
    cover?.remove();
    coveredId = id;
    cover = build(id, info, decision);
    document.documentElement.append(cover);
    holdFocus();
  }

  // The page under the cover must not take the focus. On a full page load the
  // cover can be there first, so this runs again when YouTube is ready.
  function holdFocus() {
    if (!cover) return;
    document.querySelector('ytd-page-manager')?.setAttribute('inert', '');
    const active = document.activeElement;
    // Someone who types in the search bar keeps the focus.
    if (active && (cover.contains(active) || active.closest('#masthead-container, ytd-masthead'))) return;
    cover.querySelector('button')?.focus({ preventScroll: true });
  }

  function hide(resume: boolean) {
    if (!cover) return;
    cover.remove();
    cover = null;
    coveredId = null;
    document.querySelector('ytd-page-manager')?.removeAttribute('inert');
    if (resume) void mainVideo()?.play()?.catch(() => { /* the browser can refuse to start sound */ });
  }

  function build(id: string, info: YtVideoInfo, decision: YtDecision): HTMLElement {
    const root = document.createElement('div');
    root.id = COVER_ID;
    root.setAttribute('data-sl-own-ui', '');
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-labelledby', `${COVER_ID}-title`);
    root.setAttribute('aria-describedby', `${COVER_ID}-reason`);

    const box = document.createElement('div');
    box.className = 'sl-yt-cover-box';
    const heading = document.createElement('h2');
    heading.id = `${COVER_ID}-title`;
    heading.textContent =
      decision.reason === 'blocked-channel' ? 'You blocked this channel' : 'This video looks Vietnamese';
    const reason = document.createElement('p');
    reason.id = `${COVER_ID}-reason`;
    reason.textContent = reasonText(decision);
    const video = document.createElement('p');
    video.className = 'sl-yt-cover-video';
    video.textContent = [info.title, info.channelName].filter(Boolean).join(' - ');

    const row = document.createElement('div');
    row.className = 'sl-yt-cover-row';
    row.append(
      makeButton('Go back', goBack, 'sl-yt-primary'),
      makeButton('Watch once', () => {
        watchOnce.add(id);
        refresh();
      }),
    );
    box.append(heading, reason, video, row);

    const channel = channelOf(info);
    if (channel) {
      const status = document.createElement('p');
      status.setAttribute('role', 'status');
      box.append(
        makeButton('Always allow this channel', () => {
          // The rule applies at once, so this cover is gone. If saving fails,
          // the rules go back and a new cover appears.
          void deps.allow(channel).then(ok => {
            if (!ok) reportAllowFailure();
          });
        }),
        status,
      );
    }
    root.append(box);
    return root;
  }

  function reportAllowFailure() {
    const status = cover?.querySelector('[role="status"]');
    if (status) status.textContent = 'Could not save this. Reload the page and try again.';
  }

  function makeButton(label: string, onClick: () => void, className = ''): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  function goBack() {
    if (window.history.length > 1) window.history.back();
    else window.location.assign('https://www.youtube.com/');
  }

  // Media events do not bubble, but a capturing listener on the document sees
  // them. This also catches YouTube when it starts the video again.
  function onPlay(event: Event) {
    if (!(event.target instanceof HTMLMediaElement)) return;
    learnFromInitialScript();
    learnShort();
    refresh();
    if (cover) event.target.pause();
  }

  function learnShort() {
    if (!isShortsPage()) return;
    const player = readShortsPlayer();
    if (!player) return;
    rememberVideo(player.id, { title: player.title }, false);
    const urlId = videoIdFromLocation();
    if (player.id === urlId) return;
    shortAhead = { id: player.id, urlId };
    if (shortAheadTimer !== null) clearTimeout(shortAheadTimer);
    shortAheadTimer = setTimeout(() => {
      shortAhead = null;
      refresh();
    }, SHORT_AHEAD_MS);
  }

  // YouTube takes Space on the whole page for play and pause, before the
  // button sees it, so the press is handled here first.
  function onKey(event: KeyboardEvent) {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || !cover?.contains(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.type === 'keydown' && !event.repeat) button.click();
  }

  function leaveFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => { /* already left */ });
  }

  function onFullscreenChange() {
    if (cover) leaveFullscreen();
  }

  function clearRetries() {
    for (const timer of retryTimers) clearTimeout(timer);
    retryTimers = [];
  }

  return {
    start() {
      if (running) return;
      running = true;
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head ?? document.documentElement).append(style);
      document.addEventListener('play', onPlay, true);
      document.addEventListener('playing', onPlay, true);
      document.addEventListener('fullscreenchange', onFullscreenChange);
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('keyup', onKey, true);
      learnFromInitialScript();
      const id = videoIdFromLocation();
      if (id) learnFromPage(id);
      refresh();
    },
    stop() {
      if (!running) return;
      hide(currentId() === coveredId);
      running = false;
      clearRetries();
      if (shortAheadTimer !== null) clearTimeout(shortAheadTimer);
      shortAheadTimer = null;
      shortAhead = null;
      document.removeEventListener('play', onPlay, true);
      document.removeEventListener('playing', onPlay, true);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      document.getElementById(STYLE_ID)?.remove();
    },
    refresh,
    navigated() {
      if (!running) return;
      refresh();
      holdFocus();
      clearRetries();
      const id = videoIdFromLocation();
      if (!id || knownVideo(id)?.sure) return;
      retryTimers = PAGE_RETRY_MS.map(ms =>
        setTimeout(() => {
          learnFromPage(id);
          refresh();
        }, ms),
      );
    },
  };
}
