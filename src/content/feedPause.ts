/**
 * Facebook home feed time limit.
 *
 * Counts active time on the home feed (tab visible, window focused, input in
 * the last 30s) and reports it to the background, which owns the shared
 * budget. When the budget says the feed is locked, the main column is hidden
 * and a panel shows when the feed comes back. Only the home feed is affected:
 * search, groups, profiles, Messenger and every other route stay open.
 *
 * Started from blockerBoot.ts at document_start so a locked feed never
 * paints. It must not read blockerIgnoredUrls.
 */

import type { FeedBudgetState, Settings } from '@/common/types';
import { EMPTY_FEED_BUDGET, STORAGE_KEYS } from '@/common/types';
import { isLocked } from '@/common/feedBudget';
import { isFacebookFeedRoute } from '@/common/feedRoute';

const STYLE_ID = 'sl-feed-pause-style';
const PANEL_ID = 'sl-feed-pause-panel';
const LOCK_ATTR = 'data-sl-feed-locked';
// content.ts renders its quiz into this element. It exists only while the
// panel is shown, so its removal tells content.ts to drop the quiz.
export const FEED_PAUSE_QUIZ_SLOT_ID = 'sl-feed-pause-quiz';
// "Quiz feed" style: a scrolling column over the hidden main feed. content.ts
// fills the list with quiz posts; the list's removal tells it to stop.
export const QUIZ_FEED_ID = 'sl-quiz-feed';
export const QUIZ_FEED_LIST_ID = 'sl-quiz-feed-list';

const ROUTE_POLL_MS = 1000;
const TICK_MS = 5000;
const FLUSH_MS = 15000;
const IDLE_MS = 30000;

const CSS = `
html[${LOCK_ATTR}], html[${LOCK_ATTR}] body { overflow: hidden !important; }
html[${LOCK_ATTR}] div[role="main"] { visibility: hidden !important; }
#${PANEL_ID} {
  position: fixed; z-index: 9999; left: 50%; top: 50%;
  transform: translate(-50%, -50%);
  width: min(580px, calc(100vw - 32px)); max-height: calc(100vh - 32px);
  overflow-y: auto; box-sizing: border-box;
  padding: 28px 28px 24px; border-radius: 16px; text-align: center;
  background: #ffffff; color: #1c1e21;
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
  font: 15px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
}
html.__fb-dark-mode #${PANEL_ID} { background: #242526; color: #e4e6eb; }
#${PANEL_ID} .sl-fp-title { margin: 0 0 8px; font-size: 22px; font-weight: 700; }
#${PANEL_ID} .sl-fp-when { margin: 0 0 8px; }
#${PANEL_ID} .sl-fp-sub { margin: 0; opacity: 0.7; font-size: 13px; }
#${FEED_PAUSE_QUIZ_SLOT_ID} { margin: 18px 0 0; text-align: left; }
#${FEED_PAUSE_QUIZ_SLOT_ID}:empty { display: none; }

#${QUIZ_FEED_ID} {
  position: fixed; z-index: 1; bottom: 0; box-sizing: border-box;
  overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none;
  /* Bottom room so the last post can reach the answer line. */
  padding: 16px 16px 45vh;
  font: 15px/1.34 "Segoe UI Historic", "Segoe UI", system-ui, -apple-system, Helvetica, Arial, sans-serif;
  color: #050505;
}
#${QUIZ_FEED_ID}::-webkit-scrollbar { display: none; }
#${QUIZ_FEED_ID} .sl-qf-inner { max-width: 600px; margin: 0 auto; }
#${QUIZ_FEED_ID} .sl-qf-post {
  background: #ffffff; border-radius: 8px; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  padding: 12px 16px 14px; margin: 0 0 16px;
}
#${QUIZ_FEED_ID} .sl-qf-head { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; }
#${QUIZ_FEED_ID} .sl-qf-avatar {
  flex: none; width: 40px; height: 40px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: #1877f2; color: #ffffff;
}
#${QUIZ_FEED_ID} .sl-qf-avatar svg { width: 22px; height: 22px; }
#${QUIZ_FEED_ID} .sl-qf-name { font-size: 15px; font-weight: 600; }
#${QUIZ_FEED_ID} .sl-qf-meta { font-size: 13px; color: #65676b; }
#${QUIZ_FEED_ID} .sl-qf-text { margin: 0; }
html.__fb-dark-mode #${QUIZ_FEED_ID} { color: #e4e6eb; }
html.__fb-dark-mode #${QUIZ_FEED_ID} .sl-qf-post { background: #242526; }
html.__fb-dark-mode #${QUIZ_FEED_ID} .sl-qf-meta { color: #b0b3b8; }
`;

// White feed lines on the blue avatar, the same mark as the quiz header.
export const QUIZ_FEED_AVATAR_SVG = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="14" y="16" width="36" height="4" fill="currentColor"/><rect x="14" y="27" width="28" height="4" fill="currentColor"/><rect x="14" y="38" width="32" height="4" fill="currentColor"/><path d="M 50 12 Q 60 32 50 52" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg>';

let settings: Settings | null = null;
let budget: FeedBudgetState = EMPTY_FEED_BUDGET;
let started = false;
let stopped = false;
let lastActivityAt = 0;
let lastTickAt = 0;
let lastFlushAt = 0;
let pendingMs = 0;
let routeTimer: number | null = null;
let tickTimer: number | null = null;

function isExtensionContextInvalidated(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.toLowerCase().includes('extension context invalidated');
}

function isOnFacebook(): boolean {
  return /(^|\.)facebook\.com$/i.test(location.hostname);
}

function isOnFeed(): boolean {
  return isFacebookFeedRoute(location.hostname, location.pathname);
}

function shouldLock(now: number): boolean {
  return !!settings?.feedLimitEnabled && isOnFeed() && isLocked(budget, now);
}

function formatClock(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatLeft(ms: number): string {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  // <head> may not exist yet at document_start.
  (document.head || document.documentElement).appendChild(style);
}

// The panel lives on <html>, outside React's tree, so Facebook re-renders
// cannot remove it.
function ensurePanel(): HTMLElement {
  const existing = document.getElementById(PANEL_ID);
  if (existing) return existing;
  const panel = document.createElement('div');
  panel.id = PANEL_ID;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'News Feed paused');

  const title = document.createElement('h2');
  title.className = 'sl-fp-title';
  title.textContent = 'News Feed paused';
  const when = document.createElement('p');
  when.className = 'sl-fp-when';
  const sub = document.createElement('p');
  sub.className = 'sl-fp-sub';
  sub.textContent = 'Search, groups, profiles, and Messenger still work.';
  const quizSlot = document.createElement('div');
  quizSlot.id = FEED_PAUSE_QUIZ_SLOT_ID;

  panel.append(title, when, sub, quizSlot);
  document.documentElement.appendChild(panel);
  return panel;
}

// Also lives on <html>, outside React's tree. Positioned over the hidden
// main column so the rails and top bar stay usable.
function ensureFeed(): HTMLElement {
  const existing = document.getElementById(QUIZ_FEED_ID);
  if (existing) return existing;
  const feed = document.createElement('div');
  feed.id = QUIZ_FEED_ID;
  feed.setAttribute('role', 'region');
  feed.setAttribute('aria-label', 'Quiz feed');

  const inner = document.createElement('div');
  inner.className = 'sl-qf-inner';

  const notice = document.createElement('div');
  notice.className = 'sl-qf-post sl-qf-notice';
  const head = document.createElement('div');
  head.className = 'sl-qf-head';
  const avatar = document.createElement('div');
  avatar.className = 'sl-qf-avatar';
  avatar.innerHTML = QUIZ_FEED_AVATAR_SVG;
  const who = document.createElement('div');
  const name = document.createElement('div');
  name.className = 'sl-qf-name';
  name.textContent = 'News Feed paused';
  const meta = document.createElement('div');
  meta.className = 'sl-qf-meta sl-fp-when';
  who.append(name, meta);
  head.append(avatar, who);
  const text = document.createElement('p');
  text.className = 'sl-qf-text';
  text.textContent = 'Your due cards are below. Answer them as you scroll.';
  notice.append(head, text);

  const list = document.createElement('div');
  list.id = QUIZ_FEED_LIST_ID;

  inner.append(notice, list);
  feed.append(inner);
  document.documentElement.appendChild(feed);
  return feed;
}

function positionFeed(feed: HTMLElement) {
  const banner = document.querySelector('div[role="banner"]');
  const top = Math.max(0, Math.round(banner?.getBoundingClientRect().bottom ?? 56)) || 56;
  const main = document.querySelector('div[role="main"]')?.getBoundingClientRect();
  let left: number;
  let width: number;
  if (main && main.width >= 320) {
    left = main.left;
    width = main.width;
  } else {
    width = Math.min(680, window.innerWidth);
    left = (window.innerWidth - width) / 2;
  }
  const next = { top: `${top}px`, left: `${Math.round(left)}px`, width: `${Math.round(width)}px` };
  if (feed.style.top !== next.top) feed.style.top = next.top;
  if (feed.style.left !== next.left) feed.style.left = next.left;
  if (feed.style.width !== next.width) feed.style.width = next.width;
}

function setText(el: Element | null | undefined, text: string) {
  if (el && el.textContent !== text) el.textContent = text;
}

let feedInputBound = false;

// A non-passive wheel listener makes every scroll wait for JS, so it is
// bound only while the quiz feed is on screen.
function bindFeedInput(on: boolean) {
  if (on === feedInputBound) return;
  feedInputBound = on;
  if (on) {
    window.addEventListener('wheel', onLockedWheel, { capture: true, passive: false });
    window.addEventListener('keydown', onLockedKey);
  } else {
    window.removeEventListener('wheel', onLockedWheel, { capture: true });
    window.removeEventListener('keydown', onLockedKey);
  }
}

function applyLock(now: number) {
  const root = document.documentElement;
  if (!shouldLock(now)) {
    root.removeAttribute(LOCK_ATTR);
    document.getElementById(PANEL_ID)?.remove();
    document.getElementById(QUIZ_FEED_ID)?.remove();
    bindFeedInput(false);
    return;
  }
  ensureStyle();
  root.setAttribute(LOCK_ATTR, '');
  const until = budget.lockedUntil as number;
  const text = `Back at ${formatClock(until)} (${formatLeft(until - now)} left).`;
  if (settings?.feedPauseStyle === 'feed') {
    document.getElementById(PANEL_ID)?.remove();
    const feed = ensureFeed();
    positionFeed(feed);
    setText(feed.querySelector('.sl-fp-when'), text);
    bindFeedInput(true);
  } else {
    document.getElementById(QUIZ_FEED_ID)?.remove();
    bindFeedInput(false);
    setText(ensurePanel().querySelector('.sl-fp-when'), text);
  }
}

// The page itself cannot scroll while locked, so the wheel and page keys
// over the empty main area drive the quiz feed instead. The rails, top bar
// and dialogs keep their own scrolling.
function onLockedWheel(e: WheelEvent) {
  const feed = document.getElementById(QUIZ_FEED_ID);
  if (!feed || e.ctrlKey) return;
  const target = e.target instanceof Element ? e.target : null;
  if (target && (feed.contains(target) || target.closest('[role="navigation"], [role="complementary"], [role="banner"], [role="dialog"], [role="menu"]'))) return;
  const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? feed.clientHeight : 1;
  feed.scrollBy({ top: e.deltaY * scale });
  e.preventDefault();
}

function onLockedKey(e: KeyboardEvent) {
  const feed = document.getElementById(QUIZ_FEED_ID);
  if (!feed || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target !== document.body && e.target !== document.documentElement) return;
  const page = feed.clientHeight * 0.85;
  let top: number | null = null;
  if (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) top = page;
  else if (e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) top = -page;
  else if (e.key === 'ArrowDown') top = 60;
  else if (e.key === 'ArrowUp') top = -60;
  if (e.key === 'Home') feed.scrollTo({ top: 0, behavior: 'smooth' });
  else if (e.key === 'End') feed.scrollTo({ top: feed.scrollHeight, behavior: 'smooth' });
  else if (top !== null) feed.scrollBy({ top, behavior: 'smooth' });
  else return;
  e.preventDefault();
}

function sync() {
  if (stopped) return;
  applyLock(Date.now());
}

function isCounting(now: number): boolean {
  return (
    !!settings?.feedLimitEnabled &&
    isOnFeed() &&
    !isLocked(budget, now) &&
    document.visibilityState === 'visible' &&
    document.hasFocus() &&
    now - lastActivityAt < IDLE_MS
  );
}

function flush() {
  if (pendingMs <= 0 || stopped) return;
  const ms = Math.round(pendingMs);
  pendingMs = 0;
  lastFlushAt = Date.now();
  // Started from a resolved promise because sendMessage throws synchronously
  // once the extension is reloaded, and that throw must reach the catch.
  Promise.resolve()
    .then(() => chrome.runtime.sendMessage({ type: 'feed_budget_add_usage', ms }))
    .then((response) => {
      if (response?.ok && response.data) {
        budget = response.data as FeedBudgetState;
        sync();
      }
    })
    .catch((error) => {
      if (isExtensionContextInvalidated(error)) stop();
    });
}

function tick() {
  const now = Date.now();
  // A throttled background timer can fire late; never credit more than two
  // ticks for one interval.
  const elapsed = Math.min(now - lastTickAt, TICK_MS * 2);
  lastTickAt = now;
  if (isCounting(now)) pendingMs += elapsed;
  if (now - lastFlushAt >= FLUSH_MS) flush();
}

function markActive() {
  lastActivityAt = Date.now();
}

function stop() {
  stopped = true;
  if (routeTimer !== null) clearInterval(routeTimer);
  if (tickTimer !== null) clearInterval(tickTimer);
  routeTimer = null;
  tickTimer = null;
}

export function startFeedPause(initialSettings: Settings, initialBudget: FeedBudgetState) {
  if (!isOnFacebook()) return;
  settings = initialSettings;
  budget = initialBudget;
  if (started) {
    sync();
    return;
  }
  started = true;
  lastTickAt = Date.now();
  lastFlushAt = lastTickAt;

  for (const type of ['scroll', 'wheel', 'keydown', 'touchstart']) {
    window.addEventListener(type, markActive, { capture: true, passive: true });
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
  window.addEventListener('resize', sync);

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes[STORAGE_KEYS.FEED_BUDGET]) return;
    const next = changes[STORAGE_KEYS.FEED_BUDGET].newValue as FeedBudgetState | undefined;
    budget = { ...EMPTY_FEED_BUDGET, ...next };
    sync();
  });

  // Facebook navigates with pushState in the page world, which the isolated
  // content-script world cannot patch, so the route is polled. The same poll
  // ends the lock on time. The Navigation API event makes routing instant.
  routeTimer = window.setInterval(sync, ROUTE_POLL_MS);
  tickTimer = window.setInterval(tick, TICK_MS);
  const nav = (window as Window & { navigation?: EventTarget }).navigation;
  nav?.addEventListener('currententrychange', sync);
  window.addEventListener('popstate', sync);

  sync();
}

export function updateFeedPause(nextSettings: Settings) {
  if (!started) return;
  settings = nextSettings;
  sync();
}
