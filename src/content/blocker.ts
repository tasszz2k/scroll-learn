/**
 * Content Blocker
 *
 * Hides Reels, Shorts, Sponsored, Suggested and Strangers content from social
 * media feeds. Layers, fastest first:
 *  1. CSS injection for elements with stable selectors (flicker-free).
 *  2. A batched MutationObserver. On Facebook each batch is reduced to the
 *     feed units (posts) it touched, and each unit is scored once against the
 *     independent ad signals in adSignals.ts, including advertiser names the
 *     page-world network tap reads from GraphQL feed data.
 *  3. A cheap safety tick that re-checks recently changed units, plus a full
 *     sweep every 10s for anything the observer missed.
 */

import type { Settings, AiQualityReviewMessage, AiReason, Response, AiQualityReviewResultData } from '../common/types';
import { parseApiKeys } from '../common/gemini/keys';
import { isUrlIgnored } from '../common/urlIgnore';
import {
  AD_SIGNAL_CONFIG,
  POST_ANCHOR_SEL,
  findFeedUnit,
  isAdLabel,
  isAdScore,
  isFlexLabelContainer,
  isPostLike,
  normalizeActorName,
  normalizeLabel,
  reconstructVisibleText,
  referencedSymbolIds,
  scoreFeedUnit,
  stripInvisible,
  symbolRefOf,
  type AdSignal,
  type ScoreContext,
} from './adSignals';
import { COPY_BAR_ATTR, COPY_HOST_ATTR, ensureCopyBar, removeCopyBars } from './postCopyBar';

const STYLE_ID = 'scrolllearn-blocker-styles';
const HIDDEN_CLASS = 'scrolllearn-hidden';
// Combined selector for already-hidden elements. data-sl-hidden is React-proof
// (React doesn't remove data-* attrs it doesn't render); HIDDEN_CLASS covers
// elements hidden via CSS class.
const HIDDEN_SEL = `[data-sl-hidden],.${HIDDEN_CLASS}`;

// Our own injected UI (quiz overlay, scroll blocker, confirm dialog, tooltip)
// is appended to <body>, so body-level heuristics would otherwise treat it as
// a feed post and hide the quiz while leaving the blur overlay in place.
// The debug copy bar sits inside posts and has no id, so it uses an attribute.
const OWN_UI_SEL = '[id^="scrolllearn-"], [data-sl-own-ui]';

// Regions that never hold feed posts. A walk that starts here never yields a
// feed unit, so skip the walk instead of paying for it on every mutation.
const NON_FEED_REGION_SEL = '[role="navigation"], [role="banner"], [role="complementary"]';

// No hideable unit (post, shelf, nav item, rail section) holds one of these.
// If a detector picks such an element, its boundary walk went too far, and
// hiding it would blank the page.
const PAGE_CHROME_SEL = '[role="main"], [role="feed"], [role="banner"]';

// "Suggested for you" posts render this label as plain (unobfuscated) header
// text. Exact leaf-span matches only, so organic posts that merely mention the
// word are not hidden.
const SUGGESTED_MARKERS = ['suggested for you', 'suggested posts', 'suggested'];

const TAP_SOURCE = 'scrolllearn-fb-tap';
const BLOCKER_SOURCE = 'scrolllearn-blocker';
const NETWORK_ACTOR_TTL_MS = 10 * 60 * 1000;

const TICK_MS = 750;
const LEGACY_TICK_EVERY = 3;
const FULL_SWEEP_MS = 10_000;

let blockerObserver: MutationObserver | null = null;
let currentSettings: Settings | null = null;
let periodicScanTimer: ReturnType<typeof setTimeout> | null = null;

let pendingKeywordHits: Record<string, number> = {};

// WeakSets track per-element AI review state so we don't fire duplicate
// background requests for the same post on every periodic scan. Reassigned
// to fresh sets in unhideAll so a settings change re-evaluates every post.
let aiReviewInFlight = new WeakSet<Element>();
let aiReviewResolved = new WeakSet<Element>();

// Feed units found so far. Lets findFeedUnit stop as soon as a walk reaches a
// known post instead of re-deriving the boundary on every mutation.
const knownUnits = new WeakSet<Element>();
// Units scored below the threshold in the observer pass. The tick re-checks
// them once, which catches labels whose layout or symbol arrived late.
let recheckUnits = new Set<Element>();

const AI_TEXT_MAX = 1200;
const AI_TEXT_MIN = 20;

export function matchedKeyword(text: string, keywords: string[]): string | null {
  // NFC-normalize + lowercase both sides so precomposed/decomposed Unicode
  // variants (e.g. "ê" vs "e" + combining circumflex) compare as equal.
  const lower = text.normalize('NFC').toLowerCase();
  for (const kw of keywords) {
    const kwNorm = kw.normalize('NFC').toLowerCase();
    const escaped = kwNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Use lookahead/lookbehind instead of \b so keywords starting or ending
    // with non-word characters (e.g. "$money") still respect word boundaries.
    const re = new RegExp(`(?<![\\w])${escaped}(?![\\w])`);
    if (re.test(lower)) return kw;
  }
  return null;
}

function bufferKeywordHit(keyword: string) {
  pendingKeywordHits[keyword] = (pendingKeywordHits[keyword] ?? 0) + 1;
}

function flushKeywordHits() {
  if (Object.keys(pendingKeywordHits).length === 0) return;
  const hits = { ...pendingKeywordHits };
  pendingKeywordHits = {};
  try {
    chrome.runtime.sendMessage({ type: 'increment_keyword_hits', hits }).catch(() => {});
  } catch {
    // extension context may be invalidated; drop hits silently
  }
}

// 32-bit djb2 -> 8-char hex. Must match djb2Hex in src/background/aiQualityReview.ts
// so the configHash computed here lines up with the cache key built there.
function djb2Hex(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

function computeAiConfigHash(s: Settings): string {
  const q = s.aiQualityFilter;
  const canon = [
    q.hideAiSlop ? 'A' : '',
    q.hideSpam ? 'S' : '',
    q.hideSalesAds ? 'D' : '',
    q.hideLowQuality ? 'L' : '',
    q.extraInstructions.trim(),
  ].join('|');
  return djb2Hex(canon);
}

function isAiQualityActive(s: Settings): boolean {
  const q = s.aiQualityFilter;
  if (!q?.enabled) return false;
  if (parseApiKeys(s.geminiApiKey).length === 0) return false;
  return (
    q.hideAiSlop ||
    q.hideSpam ||
    q.hideSalesAds ||
    q.hideLowQuality ||
    !!q.extraInstructions.trim()
  );
}

async function requestAiQualityReview(el: Element, text: string, settings: Settings): Promise<void> {
  if (aiReviewInFlight.has(el) || aiReviewResolved.has(el)) return;
  const clean = text.trim();
  if (clean.length < AI_TEXT_MIN) return;
  aiReviewInFlight.add(el);
  try {
    const q = settings.aiQualityFilter;
    const msg: AiQualityReviewMessage = {
      type: 'ai_quality_review',
      text: clean.slice(0, AI_TEXT_MAX),
      configHash: computeAiConfigHash(settings),
      promptConfig: {
        hideAiSlop: q.hideAiSlop,
        hideSpam: q.hideSpam,
        hideSalesAds: q.hideSalesAds,
        hideLowQuality: q.hideLowQuality,
        extraInstructions: q.extraInstructions,
      },
    };
    const resp = (await chrome.runtime.sendMessage(msg)) as Response<AiQualityReviewResultData> | undefined;
    aiReviewResolved.add(el);
    if (resp?.ok && resp.data?.hide) {
      const reason: AiReason = resp.data.reason ?? 'ai_custom';
      if (!el.hasAttribute('data-sl-hidden')) {
        hideElement(el, reasonToCategory(reason));
      }
      // Fire-and-forget persistent counter bump. Skip when the verdict came
      // from the in-memory LRU cache so a re-scroll over the same post does
      // not double-count -- the day/total bump happened on the first sighting.
      if (!resp.data.cached) {
        try {
          chrome.runtime.sendMessage({ type: 'record_ai_hide', reason }).catch(() => {});
        } catch {
          // SW asleep / context invalidated -- counter bump is best-effort.
        }
      }
    }
  } catch {
    // Service worker asleep or extension context invalidated -> fail open.
  } finally {
    aiReviewInFlight.delete(el);
  }
}

function hasContentFilters(s: Settings): boolean {
  const keywordActive = s.hideByKeyword && s.blockedKeywords.length > 0;
  return keywordActive || isAiQualityActive(s);
}

// Keyword first, AI review second. Returns true if the keyword path hid the
// candidate (caller doesn't need to do anything else); false otherwise (the
// AI request may have been kicked off, but it resolves asynchronously).
function applyContentFilters(candidate: Element, text: string, settings: Settings): boolean {
  if (candidate.hasAttribute('data-sl-hidden')) return true;
  const keywordActive = settings.hideByKeyword && settings.blockedKeywords.length > 0;
  if (keywordActive) {
    const kw = matchedKeyword(text, settings.blockedKeywords);
    if (kw) {
      if (hideElement(candidate, 'other')) bufferKeywordHit(kw);
      return true;
    }
  }
  if (isAiQualityActive(settings)) {
    void requestAiQualityReview(candidate, text, settings);
  }
  return false;
}

export type BlockCategory =
  | 'reels'
  | 'shorts'
  | 'sponsored'
  | 'suggested'
  | 'strangers'
  | 'other'
  | 'ai_slop'
  | 'ai_spam'
  | 'ai_sales'
  | 'ai_low_quality'
  | 'ai_custom';

export type BlockedCounts = Record<BlockCategory, number>;

const blockedCounts: BlockedCounts = {
  reels: 0, shorts: 0, sponsored: 0, suggested: 0, strangers: 0, other: 0,
  ai_slop: 0, ai_spam: 0, ai_sales: 0, ai_low_quality: 0, ai_custom: 0,
};

// AiReason and the AI-specific BlockCategory variants share string values so
// the content script can pass an `AiReason` straight through as a category.
function reasonToCategory(reason: AiReason | undefined): BlockCategory {
  return (reason ?? 'ai_custom') as BlockCategory;
}

// ---------------------------------------------------------------------------
// Health monitor
// ---------------------------------------------------------------------------

export type BlockerHealthVerdict = 'ok' | 'dom-outdated' | 'maybe-outdated' | 'inactive';

export interface BlockerHealth {
  verdict: BlockerHealthVerdict;
  unitsSeen: number;
  adsHidden: number;
  networkSponsoredSeen: number;
  networkMatched: number;
  signalCounts: Partial<Record<AdSignal, number>>;
}

const HEALTH_DOM_OUTDATED_MIN_NETWORK = 2;
const HEALTH_DOM_OUTDATED_MIN_UNITS = 20;
const HEALTH_MAYBE_OUTDATED_MIN_UNITS = 40;

const health = {
  unitsSeen: 0,
  adsHidden: 0,
  networkSponsoredSeen: 0,
  networkMatched: 0,
  signalCounts: {} as Partial<Record<AdSignal, number>>,
};
const seenUnits = new WeakSet<Element>();
const seenNetworkKeys = new Set<string>();
// Units that scored above zero but below the threshold: the best candidates
// for a "Copy sample" when detection has drifted.
let weakUnits: WeakRef<Element>[] = [];
let firstUnits: WeakRef<Element>[] = [];

function rememberRef(list: WeakRef<Element>[], el: Element, max: number): WeakRef<Element>[] {
  const next = list.filter(r => {
    const v = r.deref();
    return v && v !== el && v.isConnected;
  });
  next.push(new WeakRef(el));
  return next.slice(-max);
}

export function getBlockerHealth(): BlockerHealth {
  const s = currentSettings;
  const base = {
    unitsSeen: health.unitsSeen,
    adsHidden: health.adsHidden,
    networkSponsoredSeen: health.networkSponsoredSeen,
    networkMatched: health.networkMatched,
    signalCounts: { ...health.signalCounts },
  };
  if (!s || !getHostname().includes('facebook') || !s.hideFacebookSponsored || currentUrlIgnored(s)) {
    return { verdict: 'inactive', ...base };
  }
  let verdict: BlockerHealthVerdict = 'ok';
  if (
    s.blockerNetworkSignals !== false &&
    health.networkSponsoredSeen >= HEALTH_DOM_OUTDATED_MIN_NETWORK &&
    health.networkMatched === 0 &&
    health.unitsSeen >= HEALTH_DOM_OUTDATED_MIN_UNITS
  ) {
    verdict = 'dom-outdated';
  } else if (
    health.unitsSeen >= HEALTH_MAYBE_OUTDATED_MIN_UNITS &&
    health.adsHidden === 0 &&
    health.networkSponsoredSeen === 0
  ) {
    verdict = 'maybe-outdated';
  }
  return { verdict, ...base };
}

function recordAdHide(signals: AdSignal[]) {
  health.adsHidden++;
  for (const sig of signals) health.signalCounts[sig] = (health.signalCounts[sig] ?? 0) + 1;
  if (signals.includes('networkActor')) health.networkMatched++;
}

// ---------------------------------------------------------------------------
// Network signal (advertisers reported by the page-world tap)
// ---------------------------------------------------------------------------

const networkActors = new Map<string, number>();
let networkRescanQueued = false;
let tapListenerInstalled = false;

function activeNetworkActors(s: Settings): ReadonlySet<string> | undefined {
  if (s.blockerNetworkSignals === false || networkActors.size === 0) return undefined;
  const cutoff = Date.now() - NETWORK_ACTOR_TTL_MS;
  for (const [name, ts] of networkActors) {
    if (ts < cutoff) networkActors.delete(name);
  }
  return new Set(networkActors.keys());
}

/**
 * Record advertisers from sponsored feed entries. Exported so tests can feed
 * the signal without a page-world tap.
 */
export function ingestNetworkSponsored(actors: string[], ids: string[] = []) {
  const now = Date.now();
  let added = false;
  for (const raw of actors) {
    const name = normalizeActorName(raw);
    if (!name) continue;
    if (!networkActors.has(name)) added = true;
    networkActors.set(name, now);
  }
  const keys = ids.length > 0 ? ids : actors;
  for (const key of keys) {
    if (seenNetworkKeys.has(key)) continue;
    seenNetworkKeys.add(key);
    health.networkSponsoredSeen++;
  }
  if (added) queueNetworkRescan();
}

// Feed data usually arrives before the post renders, but on a slow device or
// a replayed buffer the post can already be on screen.
function queueNetworkRescan() {
  if (networkRescanQueued) return;
  networkRescanQueued = true;
  setTimeout(() => {
    networkRescanQueued = false;
    const s = currentSettings;
    if (!s || !blockerObserver || !document.body) return;
    if (!s.hideFacebookSponsored || s.blockerNetworkSignals === false) return;
    const units = new Set<Element>();
    collectUnits(document.body, units);
    processFacebookUnits(units, s, false);
  }, 0);
}

function postToTap(message: Record<string, unknown>) {
  try {
    window.postMessage({ source: BLOCKER_SOURCE, ...message }, window.location.origin);
  } catch {
    // ignore
  }
}

function installTapListener() {
  if (tapListenerInstalled) return;
  tapListenerInstalled = true;
  // A page script could forge these messages, but the only effect is hiding
  // posts, so the bridge needs no shared secret.
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data as { source?: string; type?: string; actors?: unknown; ids?: unknown } | null;
    if (!data || data.source !== TAP_SOURCE || data.type !== 'sponsored') return;
    if (currentSettings?.blockerNetworkSignals === false) return;
    const actors = Array.isArray(data.actors) ? data.actors.filter((a): a is string => typeof a === 'string') : [];
    const ids = Array.isArray(data.ids) ? data.ids.filter((a): a is string => typeof a === 'string') : [];
    ingestNetworkSponsored(actors, ids);
  });
}

function syncTap(settings: Settings) {
  if (!getHostname().includes('facebook')) return;
  installTapListener();
  postToTap({ type: 'tap-config', enabled: settings.blockerNetworkSignals !== false });
}

// ---------------------------------------------------------------------------
// CSS rules for stable selectors
// ---------------------------------------------------------------------------

function buildFacebookReelsCSS(): string {
  return `
    div[data-pagelet*="Reels"],
    div[aria-label="Reels"][role="region"] {
      display: none !important;
    }
    div:has(> div > div[aria-label="Reels"][role="region"]) {
      display: none !important;
    }
    div:has(> div[aria-label="Reels"][role="region"]) {
      display: none !important;
    }
    a[aria-label="Reels"][href*="/reel/"],
    a[href="/reel/"],
    a[href^="/reel/?"] {
      display: none !important;
    }
    :has(> a[aria-label="Reels"][href*="/reel/"]),
    :has(> a[href="/reel/"]),
    :has(> a[href^="/reel/?"]) {
      display: none !important;
    }
  `;
}

function buildInstagramReelsCSS(): string {
  return `
    a[href="/reels/"],
    a[href="/reels/"] ~ * {
      display: none !important;
    }
  `;
}

function buildYouTubeShortsCSS(): string {
  return `
    ytd-reel-shelf-renderer,
    ytd-rich-shelf-renderer[is-shorts] {
      display: none !important;
    }
    ytd-guide-entry-renderer:has(a[href="/shorts"]) {
      display: none !important;
    }
    ytd-mini-guide-entry-renderer:has(a[href="/shorts"]) {
      display: none !important;
    }
  `;
}

// The shelf title ("YouTube Playables") is translated, so the shelf is found by
// its /playables links (the "View all" button and every game card) instead.
// The sidebar entry is the one in YouTube's guide whose link is /playables.
// Not verified on a live shelf: it only shows for some accounts and regions,
// and the signed-out page has none. The sidebar entry was read from the live
// guide.
const PLAYABLES_LINK_SEL = 'a[href^="/playables"], a[href*="youtube.com/playables"]';
const PLAYABLES_SHELF_SEL = 'ytd-rich-section-renderer, ytd-rich-shelf-renderer, ytd-shelf-renderer';

function buildYouTubePlayablesCSS(): string {
  // The outer ytd-rich-section-renderer is hidden, not only the shelf inside it,
  // because the section keeps its own margin and would leave an empty gap.
  return `
    ytd-rich-section-renderer:has(${PLAYABLES_LINK_SEL}),
    ytd-rich-shelf-renderer:has(${PLAYABLES_LINK_SEL}),
    ytd-shelf-renderer:has(${PLAYABLES_LINK_SEL}) {
      display: none !important;
    }
    ytd-guide-entry-renderer:has(a[href="/playables"]),
    ytd-mini-guide-entry-renderer:has(a[href="/playables"]) {
      display: none !important;
    }
  `;
}

function buildHiddenClassCSS(): string {
  // data-sl-hidden is used for elements where React reconciliation would otherwise
  // remove our class (e.g. non-article Facebook posts). React doesn't manage
  // custom data-* attributes it doesn't render, so the attribute persists.
  return `
    .${HIDDEN_CLASS},
    [data-sl-hidden] {
      display: none !important;
    }
  `;
}

function buildCSS(settings: Settings, hostname: string): string {
  const rules: string[] = [buildHiddenClassCSS()];

  const isFacebook = hostname.includes('facebook');
  const isYouTube = hostname.includes('youtube');
  const isInstagram = hostname.includes('instagram');

  if (settings.hideFacebookReels && isFacebook) {
    rules.push(buildFacebookReelsCSS());
  }

  if (settings.hideInstagramReels && isInstagram) {
    rules.push(buildInstagramReelsCSS());
  }

  if (settings.hideYouTubeShorts && isYouTube) {
    rules.push(buildYouTubeShortsCSS());
  }

  if (settings.hideYouTubePlayables && isYouTube) {
    rules.push(buildYouTubePlayablesCSS());
  }

  return rules.join('\n');
}

// ---------------------------------------------------------------------------
// Style element management
// ---------------------------------------------------------------------------

function injectOrUpdateStyle(css: string) {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    // At document_start <head> may not exist yet; <html> accepts the style
    // just as well and the rules apply from the first paint.
    (document.head || document.documentElement).appendChild(style);
  }
  style.textContent = css;
}

function removeStyle() {
  document.getElementById(STYLE_ID)?.remove();
}

// ---------------------------------------------------------------------------
// Hiding
// ---------------------------------------------------------------------------

function getHostname(): string {
  return window.location.hostname.replace(/^(www\.|m\.)/, '');
}

function currentUrlIgnored(settings: Settings | null): boolean {
  if (!settings) return false;
  return isUrlIgnored(settings.blockerIgnoredUrls ?? [], window.location.hostname, window.location.pathname);
}

/**
 * Hide an element.
 * Uses three layers (most to least React-proof):
 *  1. Inline style display:none: React only updates inline style properties it
 *     explicitly renders; post containers render no inline styles, so ours persists
 *     through reconciliation.
 *  2. data-sl-hidden attribute: persists through reconciliation (React doesn't
 *     remove data-* attrs it doesn't render), but lost on full node remount.
 *  3. CSS class: fastest for CSS engine; may be reset by React className assignment.
 * Returns true if the element was newly hidden.
 */
function hideElement(el: Element | null, category: BlockCategory = 'other', signals?: AdSignal[]): boolean {
  if (!el) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (el.closest(OWN_UI_SEL)) return false;
  if (el.matches(PAGE_CHROME_SEL) || el.querySelector(PAGE_CHROME_SEL)) return false;
  const htmlEl = el as HTMLElement;
  if (htmlEl.style.getPropertyValue('display') === 'none') return false;
  if (el.hasAttribute('data-sl-hidden')) return false;
  htmlEl.style.setProperty('display', 'none', 'important');
  el.setAttribute('data-sl-hidden', '');
  el.classList.add(HIDDEN_CLASS);
  // Debug aid: shows in DevTools which signals hid a post.
  if (signals && signals.length > 0) el.setAttribute('data-sl-ad-signals', signals.join(' '));
  blockedCounts[category]++;
  notifyCountChange();
  return true;
}

/**
 * Walk up from `start` to find the closest feed-level container.
 */
function closestFeedUnit(start: Element, hostname: string): Element | null {
  if (hostname.includes('facebook')) {
    return (
      start.closest('[role="article"]') ||
      start.closest('[data-pagelet*="FeedUnit"]')
    );
  }
  if (hostname.includes('instagram')) {
    return start.closest('article');
  }
  return null;
}

// ---------------------------------------------------------------------------
// Legacy marker fallback (posts without a profile_name author block)
// ---------------------------------------------------------------------------

/**
 * Elements inside `scope` that carry an older "Sponsored"/"Ad" label
 * rendering. Only used for posts the unit pipeline could not place.
 */
function findLegacyAdMarkers(scope: Element, layout: boolean): Element[] {
  const results: Element[] = [];
  const doc = scope.ownerDocument;
  const skip = (el: Element) =>
    el.closest(HIDDEN_SEL) !== null ||
    el.closest('[role="article"]') !== null ||
    el.closest(NON_FEED_REGION_SEL) !== null;

  for (const link of scope.querySelectorAll('a[aria-label]')) {
    if (!skip(link) && isAdLabel(link.getAttribute('aria-label') || '', true)) results.push(link);
  }
  for (const el of scope.querySelectorAll('[aria-labelledby]')) {
    if (skip(el)) continue;
    const labelEl = doc.getElementById(el.getAttribute('aria-labelledby') || '');
    if (labelEl && isAdLabel(labelEl.textContent || '', true)) results.push(el);
  }
  if (layout) {
    for (const c of scope.querySelectorAll<HTMLElement>('span[style*="display: flex"], span[style*="display:flex"]')) {
      if (skip(c) || !isFlexLabelContainer(c)) continue;
      if (isAdLabel(reconstructVisibleText(c), true)) results.push(c);
    }
  }
  for (const el of scope.querySelectorAll('a[role="link"] span, a span[dir="auto"]')) {
    if (!skip(el) && isAdLabel(el.textContent || '', true)) results.push(el);
  }
  return results;
}

/**
 * The pre-scoring boundary walk: largest ancestor that holds no
 * [role="article"]. Only a fallback, because comment previews use that role
 * too and cut the walk short. Refuses results that reach page chrome.
 */
function legacyAdUnit(marker: Element): Element | null {
  let candidate: Element | null = null;
  let current: Element | null = marker;
  while (current && current !== document.body) {
    if (current.querySelector('[role="article"]')) break;
    candidate = current;
    current = current.parentElement;
  }
  if (!candidate || candidate.parentElement === document.body) return null;
  if (candidate.closest(NON_FEED_REGION_SEL)) return null;
  if (candidate.querySelector('[role="main"], [role="feed"], [role="navigation"], [role="banner"], [role="complementary"]')) {
    return null;
  }
  return candidate;
}

function hideLegacyMarkers(scope: Element, layout: boolean) {
  for (const marker of findLegacyAdMarkers(scope, layout)) {
    if (marker.closest(HIDDEN_SEL)) continue;
    const unit = findFeedUnit(marker, knownUnits) || legacyAdUnit(marker);
    if (unit) hideElement(unit, 'sponsored', ['labelText']);
  }
}

// ---------------------------------------------------------------------------
// Text detection helpers
// ---------------------------------------------------------------------------

/**
 * Check if an element's visible text or aria-label matches any marker.
 * `useInnerText` enables the substring check on innerText, which forces a
 * layout, so the observer path leaves it off and only the tick turns it on.
 */
function elementContainsMarker(el: Element, markers: string[], useInnerText = false): boolean {
  const lowered = markers.map(m => m.toLowerCase());
  const ariaElements = [el, ...el.querySelectorAll('[aria-label]')];
  for (const node of ariaElements) {
    const label = node.getAttribute('aria-label');
    if (label && lowered.includes(stripInvisible(label).trim().toLowerCase())) return true;
  }

  for (const child of el.querySelectorAll('span, a, div > span, use')) {
    const cleaned = stripInvisible(child.textContent || '').trim().toLowerCase();
    if (cleaned && lowered.includes(cleaned)) return true;
  }

  if (useInnerText) {
    try {
      const innerText = stripInvisible((el as HTMLElement).innerText || '').toLowerCase();
      for (const m of lowered) {
        // Only at the start of a line, to avoid false positives on long posts.
        if (innerText.startsWith(m) || innerText.includes('\n' + m)) return true;
      }
    } catch {
      // innerText may not be available on non-HTML elements
    }
  }
  return false;
}

/**
 * True if `el` contains a leaf span whose exact (invisible-stripped) text is a
 * suggested marker, skipping the post body and comments so prose that happens
 * to contain the word does not match.
 */
function containsSuggestedLabel(el: Element): boolean {
  for (const span of el.querySelectorAll('span')) {
    if (span.querySelector('span')) continue;
    if (span.closest('[data-ad-rendering-role="story_message"]')) continue;
    const article = span.closest('[role="article"]');
    if (article && article !== el && el.contains(article)) continue;
    if (SUGGESTED_MARKERS.includes(normalizeLabel(span.textContent || ''))) return true;
  }
  return false;
}

function isFacebookSuggested(unit: Element, layout: boolean): boolean {
  for (const el of unit.querySelectorAll('[aria-labelledby]')) {
    const labelEl = document.getElementById(el.getAttribute('aria-labelledby') || '');
    if (labelEl && SUGGESTED_MARKERS.includes(normalizeLabel(labelEl.textContent || ''))) return true;
  }
  if (layout) {
    for (const c of unit.querySelectorAll<HTMLElement>('span[style*="display: flex"]')) {
      if (!isFlexLabelContainer(c)) continue;
      if (SUGGESTED_MARKERS.includes(normalizeLabel(reconstructVisibleText(c)))) return true;
    }
  }
  return containsSuggestedLabel(unit);
}

/**
 * Facebook-specific: detect posts from accounts the user does not follow.
 * These posts have a visible "Follow"/"Join" button next to the author name.
 * Comments and the post body are skipped, so a "Follow" link in a shared card
 * or comment thread does not count.
 */
function isFacebookStranger(unit: Element): boolean {
  const isArticle = unit.getAttribute('role') === 'article';
  const candidates = unit.querySelectorAll('[role="button"], a[role="link"], a[tabindex="0"], div[tabindex="0"]');
  for (const el of candidates) {
    const text = stripInvisible(el.textContent || '').trim();
    if (text !== 'Follow' && text !== 'Join') continue;
    if (el.closest('[data-ad-rendering-role="story_message"]')) continue;
    const article = el.closest('[role="article"]');
    if (article && article !== unit) continue;
    if (el.closest('[aria-label*="comment" i]')) continue;
    if (el.closest(POST_ANCHOR_SEL) || isArticle) return true;
  }
  return false;
}

/**
 * Instagram-specific: detect posts from accounts the user does not follow.
 * These posts have a "Follow" button in the article header.
 */
function isInstagramStranger(article: Element): boolean {
  const header = article.querySelector('header');
  if (!header) return false;

  const candidates = header.querySelectorAll('button, a, div[role="button"]');
  for (const el of candidates) {
    const text = stripInvisible(el.textContent || '').trim();
    if (text === 'Follow') return true;

    const label = el.getAttribute('aria-label');
    if (label && stripInvisible(label).trim() === 'Follow') return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Facebook right rail
// ---------------------------------------------------------------------------

// Facebook's desktop right rail shows ads as a standalone section: a plain
// <h3>Sponsored</h3> heading followed by ad cards. The heading sits outside any
// post or link, and the cards' aria-labelledby targets are not in the DOM, so
// none of the post-level detectors see it. A heading alone never hides
// anything: the section must also hold an ad card, recognized by
// attributionsrc (Attribution Reporting API, set only on ad click-throughs) or
// the card menu's accessible label.
const RIGHT_RAIL_AD_CARD_SEL = 'a[attributionsrc], [aria-label*="sponsored content" i]';
const FEED_SEL = '[role="article"], [role="feed"]';
const RIGHT_RAIL_MAX_DEPTH = 15;
// The rail column can briefly hold only the ad section while Contacts and
// Birthdays stream in; an uncapped single-child climb would hide the column
// and everything later rendered into it.
const RIGHT_RAIL_MAX_WRAPPERS = 4;

function isAdHeading(el: Element): boolean {
  return isAdLabel(el.textContent || '', true);
}

function rightRailAdSection(heading: Element): Element | null {
  let section: Element | null = heading.parentElement;
  for (let i = 0; section && section !== document.body && i < RIGHT_RAIL_MAX_DEPTH; i++) {
    if (section.querySelector(FEED_SEL)) return null;
    if (section.querySelector(RIGHT_RAIL_AD_CARD_SEL)) break;
    section = section.parentElement;
  }
  if (!section || section === document.body || !section.querySelector(RIGHT_RAIL_AD_CARD_SEL)) {
    return null;
  }
  for (let i = 0; i < RIGHT_RAIL_MAX_WRAPPERS; i++) {
    const parent: Element | null = section.parentElement;
    if (!parent || parent === document.body || parent.children.length !== 1) break;
    if (parent.hasAttribute('role') || parent.hasAttribute('data-pagelet')) break;
    section = parent;
  }
  return section;
}

function scanRightRailSponsored(scope: Element) {
  const headings = new Set<Element>();
  const consider = (h: Element) => {
    if (h.closest(FEED_SEL) || h.closest(HIDDEN_SEL)) return;
    if (isAdHeading(h)) headings.add(h);
  };

  for (const h of scope.querySelectorAll('h3')) consider(h);
  if (scope.matches?.('h3')) consider(scope);

  // The section is a React Suspense boundary, so ad cards can land after the
  // heading. A card-only mutation looks upward for its heading instead.
  if (headings.size === 0) {
    const card = scope.matches?.(RIGHT_RAIL_AD_CARD_SEL) ? scope : scope.querySelector(RIGHT_RAIL_AD_CARD_SEL);
    if (card && !card.closest(FEED_SEL)) {
      let up: Element | null = scope.parentElement;
      for (let i = 0; up && up !== document.body && i < RIGHT_RAIL_MAX_DEPTH; i++) {
        if (up.querySelector(FEED_SEL)) break;
        for (const h of up.querySelectorAll('h3')) consider(h);
        if (headings.size > 0) break;
        up = up.parentElement;
      }
    }
  }

  for (const h of headings) {
    const section = rightRailAdSection(h);
    if (section) hideElement(section, 'sponsored');
  }
}

// ---------------------------------------------------------------------------
// Facebook feed units
// ---------------------------------------------------------------------------

const UNIT_ANCHOR_SEL = `${POST_ANCHOR_SEL}, [aria-posinset]`;

function isTopLevelArticle(el: Element): boolean {
  return el.getAttribute('role') === 'article' && !el.parentElement?.closest('[role="article"]');
}

/**
 * Add every feed unit that `root` touches to `out`: units inside it (one per
 * author block) and the unit that contains it. Returns false when none was
 * found, so the caller can try the legacy marker fallback.
 */
function collectUnits(root: Element, out: Set<Element>): boolean {
  let found = false;
  const add = (u: Element | null) => {
    if (u && !u.closest(HIDDEN_SEL)) {
      out.add(u);
      found = true;
    }
  };

  const anchors: Element[] = root.matches(UNIT_ANCHOR_SEL) ? [root] : [];
  for (const a of root.querySelectorAll(UNIT_ANCHOR_SEL)) anchors.push(a);
  for (const a of anchors) add(findFeedUnit(a, knownUnits));

  if (!found && !root.closest(NON_FEED_REGION_SEL)) {
    add(findFeedUnit(root, knownUnits));
  }

  // A post that streamed in alone had no sibling to mark its boundary. Once a
  // later post reveals the feed level, pick up its earlier siblings too.
  for (const u of Array.from(out)) {
    const parent = u.parentElement;
    if (!parent) continue;
    for (const sib of parent.children) {
      if (sib === u || knownUnits.has(sib) || out.has(sib)) continue;
      if (isPostLike(sib)) {
        knownUnits.add(sib);
        add(sib);
      }
    }
  }

  // Older layouts (and m.facebook.com) wrap each post in a top-level article
  // with no author block; the article itself is the unit. Comment articles
  // are top-level too in the current layout, so only accept an article that
  // holds an author block, or any article when the page has none at all.
  if (!found) {
    const articles: Element[] = root.matches('[role="article"]') ? [root] : [];
    for (const a of root.querySelectorAll('[role="article"]')) articles.push(a);
    const parentArticle = root.parentElement?.closest('[role="article"]');
    if (parentArticle) articles.push(parentArticle);
    let pageHasAuthorBlocks: boolean | null = null;
    for (const a of articles) {
      if (!isTopLevelArticle(a)) continue;
      if (!a.querySelector(POST_ANCHOR_SEL)) {
        pageHasAuthorBlocks ??= document.querySelector(POST_ANCHOR_SEL) !== null;
        if (pageHasAuthorBlocks) continue;
      }
      add(a);
    }
  }
  return found;
}

type UnitDecision = { unit: Element; category: BlockCategory; signals?: AdSignal[] };

/**
 * Score each unit once and hide the ones that qualify. Every read (including
 * the getBoundingClientRect calls of flex label reconstruction) happens
 * before the first write, so a batch costs at most one forced layout.
 */
function processFacebookUnits(units: Iterable<Element>, s: Settings, recheck: boolean) {
  const layout = true;
  const ctx: ScoreContext = { networkActors: activeNetworkActors(s), layout };
  const decisions: UnitDecision[] = [];
  const contentFilters = hasContentFilters(s);

  for (const unit of units) {
    if (!unit.isConnected || unit.closest(HIDDEN_SEL) || unit.closest(OWN_UI_SEL)) continue;
    knownUnits.add(unit);
    if (!seenUnits.has(unit)) {
      seenUnits.add(unit);
      health.unitsSeen++;
      if (firstUnits.length < 3) firstUnits = rememberRef(firstUnits, unit, 3);
    }

    if (s.hideFacebookSponsored) {
      const result = scoreFeedUnit(unit, ctx);
      if (isAdScore(result)) {
        decisions.push({ unit, category: 'sponsored', signals: result.signals });
        continue;
      }
      if (result.score > 0) weakUnits = rememberRef(weakUnits, unit, 5);
    }
    if (s.hideFacebookSuggested && isFacebookSuggested(unit, layout)) {
      decisions.push({ unit, category: 'suggested' });
      continue;
    }
    if (s.hideFacebookStrangers && isFacebookStranger(unit)) {
      decisions.push({ unit, category: 'strangers' });
      continue;
    }
    if (!recheck) recheckUnits.add(unit);
  }

  for (const d of decisions) {
    if (hideElement(d.unit, d.category, d.signals) && d.category === 'sponsored') {
      recordAdHide(d.signals ?? []);
    }
    recheckUnits.delete(d.unit);
  }

  if (contentFilters) {
    for (const unit of units) {
      if (unit.closest(HIDDEN_SEL)) continue;
      applyContentFilters(unit, stripInvisible(unit.textContent || ''), s);
    }
  }
}

// ---------------------------------------------------------------------------
// Facebook Reels navigation
// ---------------------------------------------------------------------------

/**
 * Find and hide Facebook's Reels navigation items by aria-label and text.
 * Covers: top navigation bar (aria-label), sidebar (text-based divs),
 * and mobile tab bar (aria-label + href).
 */
function hideFacebookReelsNavByText(el: Element) {
  // Strategy 1: aria-label="Reels" (top bar, mobile tab bar)
  const ariaMatches = el.querySelectorAll('[aria-label="Reels"]');
  for (const match of ariaMatches) {
    // Skip the feed carousel region
    if (match.getAttribute('role') === 'region') continue;
    if (match.closest('[role="article"]')) continue;
    const link = match.closest('a') || match;
    hideElement(link.parentElement || link, 'reels');
  }

  // Strategy 2: text content "Reels" (desktop sidebar)
  // Sidebar items are plain divs, not links. Walk up from the text span
  // to find the nav item container: the first ancestor that contains an
  // icon element (i/svg/img) in a sibling branch.
  const spans = el.querySelectorAll('span');
  for (const span of spans) {
    if (span.querySelector('span')) continue; // only leaf spans
    const text = stripInvisible(span.textContent || '').trim();
    if (text !== 'Reels') continue;
    if (span.closest('[role="article"]') ||
        span.closest('[role="region"]') ||
        span.closest('[data-pagelet*="FeedUnit"]') ||
        span.closest('[aria-label="Reels"]')) continue;

    // Try link/role selectors first
    const linkItem = span.closest('a') || span.closest('[role="link"]');
    if (linkItem) {
      hideElement(linkItem, 'reels');
      continue;
    }

    // Walk up to the nav item container: the first ancestor that also
    // contains an icon element (i/svg/img) not inside the span itself.
    let current: Element | null = span.parentElement;
    for (let i = 0; i < 12 && current && current !== document.body; i++) {
      if (current.querySelector('i, svg, img')) {
        hideElement(current, 'reels');
        break;
      }
      current = current.parentElement;
    }
  }
}

const FB_REELS_NAV_SEL = 'a[aria-label="Reels"][href*="/reel/"], a[href="/reel/"], a[href^="/reel/?"], a[href="/reel"]';

/**
 * Scan an element (and its subtree) for everything except Facebook feed
 * units, which the unit pipeline handles.
 */
function scanElement(el: Element, settings: Settings, hostname: string) {
  if (el.closest(OWN_UI_SEL)) return;
  const isFacebook = hostname.includes('facebook');
  const isInstagram = hostname.includes('instagram');
  const isYouTube = hostname.includes('youtube');

  // --- Facebook Reels ---
  if (settings.hideFacebookReels && isFacebook) {
    const reelsRegions = el.querySelectorAll('div[aria-label="Reels"][role="region"]');
    for (const region of reelsRegions) {
      const parent = region.parentElement?.parentElement || region.parentElement;
      hideElement(parent, 'reels');
    }
    if (el.matches?.('div[aria-label="Reels"][role="region"]')) {
      const parent = el.parentElement?.parentElement || el.parentElement;
      hideElement(parent, 'reels');
    }
    for (const btn of el.querySelectorAll(FB_REELS_NAV_SEL)) {
      if (!btn.closest('[role="article"]')) hideElement(btn.parentElement || btn, 'reels');
    }
    if (el.matches?.(FB_REELS_NAV_SEL) && !el.closest('[role="article"]')) {
      hideElement(el.parentElement || el, 'reels');
    }
    hideFacebookReelsNavByText(el);
    for (const link of el.querySelectorAll('a[href*="/reel/"]')) {
      const feedUnit = closestFeedUnit(link, hostname) || link.closest('div[data-pagelet]');
      if (feedUnit) hideElement(feedUnit, 'reels');
    }
    if (elementContainsMarker(el, ['Reels', 'Reels and short videos'])) {
      const unit = closestFeedUnit(el, hostname) || el.closest('div[data-pagelet]');
      hideElement(unit, 'reels');
    }
  }

  // --- Instagram Reels ---
  if (settings.hideInstagramReels && isInstagram) {
    for (const link of el.querySelectorAll('a[href*="/reel/"]')) {
      hideElement(link.closest('article'), 'reels');
    }
    for (const link of el.querySelectorAll('a[href="/reels/"]')) {
      hideElement(link.closest('div') || link.parentElement, 'reels');
    }
  }

  // --- YouTube Shorts (observer fallback for sidebar) ---
  if (settings.hideYouTubeShorts && isYouTube) {
    const shortsLinks = el.querySelectorAll(
      'ytd-guide-entry-renderer a[href="/shorts"], ytd-mini-guide-entry-renderer a[href="/shorts"], ' +
      'ytd-guide-entry-renderer a[title="Shorts"], ytd-mini-guide-entry-renderer a[title="Shorts"]'
    );
    for (const link of shortsLinks) {
      hideElement(
        link.closest('ytd-guide-entry-renderer') ||
        link.closest('ytd-mini-guide-entry-renderer'),
        'shorts'
      );
    }
    for (const shelf of el.querySelectorAll('ytd-reel-shelf-renderer')) {
      hideElement(shelf, 'shorts');
    }
    for (const chip of el.querySelectorAll('yt-chip-cloud-chip-renderer')) {
      const text = stripInvisible(chip.textContent || '').trim();
      if (text.toLowerCase() === 'shorts') {
        hideElement(chip, 'shorts');
      }
    }
  }

  // --- YouTube Playables (observer fallback; the CSS rule needs :has) ---
  if (settings.hideYouTubePlayables && isYouTube) {
    const links = Array.from(el.querySelectorAll(PLAYABLES_LINK_SEL));
    // A late-rendered card or button can be the changed root itself, or sit
    // inside the link.
    const ownLink = el.closest?.(PLAYABLES_LINK_SEL);
    if (ownLink) links.push(ownLink);
    for (const link of links) {
      const entry = link.closest('ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer');
      if (entry) {
        if (link.getAttribute('href') === '/playables') hideElement(entry, 'other');
        continue;
      }
      // Outermost match, so no empty rich-section wrapper stays behind.
      let container: Element | null = null;
      for (let c = link.closest(PLAYABLES_SHELF_SEL); c; c = c.parentElement?.closest(PLAYABLES_SHELF_SEL) ?? null) {
        container = c;
      }
      hideElement(container, 'other');
    }
  }

  // --- Facebook right-rail Sponsored ---
  if (settings.hideFacebookSponsored && isFacebook) {
    scanRightRailSponsored(el);
  }

  // --- Instagram Sponsored / Suggested / Strangers ---
  if (isInstagram) {
    const articles: Element[] = el.tagName === 'ARTICLE' ? [el] : Array.from(el.querySelectorAll('article'));
    const parentArticle = el.closest('article');
    if (parentArticle && !articles.includes(parentArticle)) articles.push(parentArticle);
    for (const article of articles) {
      if (settings.hideInstagramSponsored && elementContainsMarker(article, ['Sponsored'])) {
        hideElement(article, 'sponsored');
        continue;
      }
      if (settings.hideInstagramSuggested &&
          elementContainsMarker(article, ['Suggested for you', 'Suggested Posts', 'Suggested'])) {
        hideElement(article, 'suggested');
        continue;
      }
      if (settings.hideInstagramStrangers && isInstagramStranger(article)) {
        hideElement(article, 'strangers');
      }
    }
  }

  // --- Content filters (keyword first, AI review second) ---
  if (hasContentFilters(settings)) {
    if (isFacebook) {
      // Article and [role="feed"] children candidates. Feed units without
      // either are covered by processFacebookUnits.
      const seen = new Set<Element>();
      const candidates: Element[] = [];
      const addCandidate = (e: Element) => {
        if (!seen.has(e)) { seen.add(e); candidates.push(e); }
      };

      if (el.getAttribute('role') === 'article') {
        addCandidate(el);
      } else {
        for (const a of el.querySelectorAll('[role="article"]')) addCandidate(a);
      }
      const parentArticle = el.closest('[role="article"]');
      if (parentArticle) addCandidate(parentArticle);

      for (const feed of el.querySelectorAll('[role="feed"]')) {
        for (const child of feed.children) addCandidate(child);
      }
      const parentFeed = el.closest('[role="feed"]');
      if (parentFeed) {
        for (const child of parentFeed.children) addCandidate(child);
      }
      if (el.getAttribute('role') === 'feed') {
        for (const child of el.children) addCandidate(child);
      }

      for (const candidate of candidates) {
        applyContentFilters(candidate, stripInvisible(candidate.textContent || ''), settings);
      }

      // Fallback for feed-level posts without [role="article"] (colored-bg,
      // link-share cards, group posts). When the MutationObserver adds a direct
      // feed child (parent has 8+ children), story_message data-* attrs may not
      // be set yet; scan textContent directly before the periodic tick catches it.
      const elParent = el.parentElement;
      if (elParent && elParent.children.length >= 8) {
        applyContentFilters(el, stripInvisible(el.textContent || ''), settings);
      }
    }

    if (isInstagram) {
      const articles: Element[] = el.tagName === 'ARTICLE'
        ? [el]
        : Array.from(el.querySelectorAll('article'));
      const parentArticle = el.closest('article');
      if (parentArticle && !articles.includes(parentArticle)) articles.push(parentArticle);
      for (const article of articles) {
        applyContentFilters(article, stripInvisible(article.textContent || ''), settings);
      }
    }

    if (isYouTube) {
      const ytSel = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer';
      const items: Element[] = el.matches?.(ytSel) ? [el] : Array.from(el.querySelectorAll(ytSel));
      const parentItem = el.closest?.(ytSel);
      if (parentItem && !items.includes(parentItem)) items.push(parentItem);
      for (const item of items) {
        applyContentFilters(item, stripInvisible(item.textContent || ''), settings);
      }
    }
  }
}

function needsFacebookUnits(s: Settings): boolean {
  return s.hideFacebookSponsored || s.hideFacebookSuggested || s.hideFacebookStrangers || hasContentFilters(s);
}

/**
 * Run one batch of changed roots: the generic per-root scan, then the
 * Facebook unit pipeline over every unit the batch touched.
 */
function processRoots(roots: Iterable<Element>, settings: Settings, hostname: string) {
  const isFacebook = hostname.includes('facebook');
  const fbUnits = isFacebook && needsFacebookUnits(settings);
  const units = new Set<Element>();
  for (const root of roots) {
    if (!root.isConnected || root.closest(OWN_UI_SEL) || root.closest(HIDDEN_SEL)) continue;
    scanElement(root, settings, hostname);
    if (!fbUnits) continue;
    const found = collectUnits(root, units);
    if (!found && settings.hideFacebookSponsored && !root.closest(NON_FEED_REGION_SEL)) {
      hideLegacyMarkers(root, true);
    }
  }
  if (units.size > 0) processFacebookUnits(units, settings, false);
}

/**
 * Full-page scan for all blockable content.
 */
function scanPage(settings: Settings) {
  if (!document.body) return;
  processRoots([document.body], settings, getHostname());
}

// ---------------------------------------------------------------------------
// MutationObserver
// ---------------------------------------------------------------------------

const OBSERVED_ATTRIBUTES = ['aria-label', 'aria-labelledby', 'style', 'attributionsrc', 'href'];

// Text-only mutations are constant on Facebook (timestamps, video timers,
// counters). Only text that could be a label is worth a re-score.
function isMarkerText(text: string | null): boolean {
  if (!text || text.length > 40) return false;
  const t = normalizeLabel(text);
  if (!t) return false;
  return isAdLabel(t, true) || SUGGESTED_MARKERS.includes(t) || t === 'follow' || t === 'join';
}

/**
 * Elements that point at an id added in this batch: label links whose
 * <use> references a newly added <symbol>, and aria-labelledby owners of a
 * newly added label node. Covers labels that render after their post.
 */
function collectLateReferrers(added: Element, out: Set<Element>) {
  const symbolIds: string[] = [];
  if (added.tagName.toLowerCase() === 'symbol' && added.id) symbolIds.push(added.id);
  if (added.firstElementChild) {
    for (const s of added.querySelectorAll('symbol[id]')) symbolIds.push(s.id);
  }
  if (symbolIds.length > 0) {
    for (const use of document.querySelectorAll('a[href^="?"] use, a[target="_blank"] use')) {
      if (symbolIds.includes(symbolRefOf(use))) {
        const link = use.closest('a');
        if (link) out.add(link);
      }
    }
  }

  if (added.id && /^[\w:-]+$/.test(added.id) && isMarkerText(added.textContent)) {
    for (const owner of document.querySelectorAll(`[aria-labelledby~="${added.id}"]`)) out.add(owner);
  }
}

function onMutations(mutations: MutationRecord[]) {
  const s = currentSettings;
  if (!s) return;
  const hostname = getHostname();
  const isFacebook = hostname.includes('facebook');
  const roots = new Set<Element>();

  for (const m of mutations) {
    if (m.type === 'childList') {
      for (const node of m.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          const el = node as Element;
          roots.add(el);
          if (isFacebook) collectLateReferrers(el, roots);
        } else if (node.nodeType === Node.TEXT_NODE && isFacebook && isMarkerText(node.textContent)) {
          if (node.parentElement) roots.add(node.parentElement);
        }
      }
    } else if (m.type === 'attributes') {
      const target = m.target as Element;
      // Facebook animates inline styles on many elements; only the flex
      // label row (a span) depends on style.
      if (m.attributeName === 'style' && target.tagName !== 'SPAN') continue;
      roots.add(target);
    } else if (m.type === 'characterData') {
      if (isMarkerText(m.target.textContent) && m.target.parentElement) roots.add(m.target.parentElement);
    }
  }
  if (roots.size === 0) return;
  processRoots(topLevelRoots(roots), s, hostname);
}

// Drop roots nested inside another root of the same batch; the outer scan
// already covers them.
function topLevelRoots(roots: Set<Element>): Element[] {
  const out: Element[] = [];
  for (const r of roots) {
    if (!r.isConnected) continue;
    let nested = false;
    for (let p = r.parentElement; p; p = p.parentElement) {
      if (roots.has(p)) { nested = true; break; }
    }
    if (!nested) out.push(r);
  }
  return out;
}

function startObserver(settings: Settings) {
  if (blockerObserver) return;

  const hostname = getHostname();
  const isFacebook = hostname.includes('facebook');

  blockerObserver = new MutationObserver(onMutations);
  const options: MutationObserverInit = { childList: true, subtree: true };
  if (isFacebook) {
    options.attributes = true;
    options.attributeFilter = OBSERVED_ATTRIBUTES;
    options.characterData = true;
  }
  // documentElement exists at document_start; <body> may not yet.
  blockerObserver.observe(document.documentElement, options);

  if (document.body) {
    scanPage(settings);
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      if (currentSettings && blockerObserver) scanPage(currentSettings);
    }, { once: true });
  }

  startPeriodicScan(hostname);
}

// ---------------------------------------------------------------------------
// Safety tick
// ---------------------------------------------------------------------------

/**
 * Every TICK_MS: re-check Facebook units the observer scored below the
 * threshold (late layout, late symbols). Every LEGACY_TICK_EVERY ticks: the
 * Instagram/YouTube article scans, which need innerText. Every FULL_SWEEP_MS:
 * a document-wide sweep for anything the observer missed.
 */
function startPeriodicScan(hostname: string) {
  stopPeriodicScan();

  const isFacebook = hostname.includes('facebook');
  const isInstagram = hostname.includes('instagram');
  const isYouTube = hostname.includes('youtube');
  if (!isFacebook && !isInstagram && !isYouTube) return;

  let tickCount = 0;
  let lastSweep = Date.now();

  const tick = () => {
    // Reschedule first so the timer survives any error below.
    periodicScanTimer = setTimeout(tick, TICK_MS);
    const s = currentSettings;
    if (!s || !document.body) return;
    tickCount++;

    if (isFacebook) {
      if (recheckUnits.size > 0 && needsFacebookUnits(s)) {
        const units = recheckUnits;
        recheckUnits = new Set();
        processFacebookUnits(units, s, true);
      }
      if (Date.now() - lastSweep >= FULL_SWEEP_MS) {
        lastSweep = Date.now();
        sweepFacebook(s);
      }
      mountDebugCopyBars(s);
    }

    if (tickCount % LEGACY_TICK_EVERY === 0) {
      if (isInstagram) tickInstagram(s);
      if (isYouTube && hasContentFilters(s)) {
        const ytSel = 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer';
        for (const item of document.querySelectorAll(`${ytSel}:not(.${HIDDEN_CLASS})`)) {
          applyContentFilters(item, stripInvisible(item.textContent || ''), s);
        }
      }
    }

    flushKeywordHits();
  };

  periodicScanTimer = setTimeout(tick, TICK_MS);
}

function sweepFacebook(s: Settings) {
  const body = document.body;

  if (s.hideFacebookReels) {
    for (const btn of document.querySelectorAll(FB_REELS_NAV_SEL)) {
      if (!btn.closest('[role="article"]')) hideElement(btn.parentElement || btn, 'reels');
    }
    hideFacebookReelsNavByText(body);
  }

  if (s.hideFacebookSponsored) {
    scanRightRailSponsored(body);
  }

  if (needsFacebookUnits(s)) {
    const units = new Set<Element>();
    collectUnits(body, units);
    processFacebookUnits(units, s, true);
  }

  if (s.hideFacebookSponsored) hideLegacyMarkers(body, true);

  if (!hasContentFilters(s)) return;
  const notHidden = `:not(.${HIDDEN_CLASS}):not([data-sl-hidden])`;
  for (const article of document.querySelectorAll(`[role="article"]${notHidden}`)) {
    applyContentFilters(article, stripInvisible(article.textContent || ''), s);
  }

  // Non-article post types (colored-bg posts, link-share cards, group posts)
  // that no unit anchor reached.
  const keywordActive = s.hideByKeyword && s.blockedKeywords.length > 0;
  for (const sm of document.querySelectorAll('[data-ad-rendering-role="story_message"]')) {
    if (sm.closest(HIDDEN_SEL) || sm.closest('[role="article"]')) continue;
    const container = findFeedUnit(sm, knownUnits) || storyMessageContainer(sm);
    if (!container) continue;
    const raw = stripInvisible(sm.textContent || '');
    if (keywordActive) {
      const kw = matchedKeyword(raw, s.blockedKeywords);
      if (kw) {
        if (hideElement(container, 'other')) bufferKeywordHit(kw);
        continue;
      }
    }
    if (isAiQualityActive(s)) void requestAiQualityReview(container, raw, s);
  }
}

// Walk up from a story_message to its post-level container. Stops when the
// parent has 8+ children (feed level) or at explicit signals.
function storyMessageContainer(sm: Element): Element | null {
  let cur: Element | null = sm;
  while (cur && cur !== document.body) {
    const p: Element | null = cur.parentElement;
    if (!p) break;
    if (p.getAttribute('role') === 'feed') return cur;
    if (cur.hasAttribute('data-pagelet')) return cur;
    if (p.children.length >= 8) return cur;
    cur = p;
  }
  return null;
}

function tickInstagram(s: Settings) {
  const notHidden = `:not(.${HIDDEN_CLASS}):not([data-sl-hidden])`;
  for (const article of document.querySelectorAll(`article${notHidden}`)) {
    if (s.hideInstagramSponsored && elementContainsMarker(article, ['Sponsored'], true)) {
      hideElement(article, 'sponsored');
      continue;
    }
    if (s.hideInstagramSuggested &&
        elementContainsMarker(article, ['Suggested for you', 'Suggested Posts', 'Suggested'], true)) {
      hideElement(article, 'suggested');
      continue;
    }
    if (s.hideInstagramStrangers && isInstagramStranger(article)) {
      hideElement(article, 'strangers');
      continue;
    }
    if (hasContentFilters(s)) {
      applyContentFilters(article, stripInvisible(article.textContent || ''), s);
    }
  }
}

function stopPeriodicScan() {
  if (periodicScanTimer !== null) {
    clearTimeout(periodicScanTimer);
    periodicScanTimer = null;
  }
}

function stopObserver() {
  blockerObserver?.disconnect();
  blockerObserver = null;
  stopPeriodicScan();
}

// ---------------------------------------------------------------------------
// Blocked count notification
// ---------------------------------------------------------------------------

function totalBlocked(): number {
  let sum = 0;
  for (const k in blockedCounts) sum += blockedCounts[k as BlockCategory];
  return sum;
}

type CountListener = (count: number) => void;
const countListeners: CountListener[] = [];

function notifyCountChange() {
  const total = totalBlocked();
  for (const listener of countListeners) {
    listener(total);
  }
}

export function onBlockedCountChange(listener: CountListener) {
  countListeners.push(listener);
  listener(totalBlocked());
}

export function getBlockedCount(): number {
  return totalBlocked();
}

export function getBlockedCounts(): BlockedCounts {
  return { ...blockedCounts };
}

// ---------------------------------------------------------------------------
// Copy sample (health monitor support)
// ---------------------------------------------------------------------------

const SAMPLE_MAX_CHARS = 60_000;

function sanitizeUrl(value: string): string {
  if (/^https?:\/\/[^/]*(fbcdn\.net|scontent)/.test(value)) return 'https://scontent.example/img';
  return value
    .replace(/(__cft__\[\d+\]=)[^&#]*/g, '$1X')
    .replace(/(__tn__=)[^&#]*/g, '$1X')
    .replace(/([?&](?:h|s|fbclid|eid|_nc_[a-z]+)=)[^&#]*/g, '$1X');
}

function sanitizeClone(root: Element): Element {
  const clone = root.cloneNode(true) as Element;
  for (const bar of clone.querySelectorAll(`[${COPY_BAR_ATTR}]`)) bar.remove();
  clone.removeAttribute(COPY_HOST_ATTR);
  const all = [clone, ...clone.querySelectorAll('*')];
  for (const el of all) {
    el.removeAttribute('class');
    for (const attr of Array.from(el.attributes)) {
      if (/^(href|src|srcset|xlink:href)$/.test(attr.name)) {
        el.setAttribute(attr.name, sanitizeUrl(attr.value));
      }
    }
  }
  return clone;
}

function sampleHeader(unit: Element): Element {
  const pn = unit.querySelector(POST_ANCHOR_SEL);
  if (!pn) return unit;
  let cur: Element = pn;
  for (let i = 0; i < 12 && cur.parentElement && cur !== unit; i++) {
    if (cur.querySelector('[aria-haspopup="menu"]')) break;
    cur = cur.parentElement;
  }
  return cur.parentElement && cur !== unit ? cur.parentElement : cur;
}

function describeChain(el: Element): string[] {
  const chain: string[] = [];
  let cur: Element | null = el;
  for (let i = 0; cur && cur !== document.body && i < 12; i++) {
    chain.push(
      `${cur.tagName.toLowerCase()} role=${cur.getAttribute('role')} pagelet=${cur.getAttribute('data-pagelet')} ` +
      `posinset=${cur.getAttribute('aria-posinset')} kids=${cur.children.length} ` +
      `profileNames=${cur.querySelectorAll(POST_ANCHOR_SEL).length}`
    );
    cur = cur.parentElement;
  }
  return chain;
}

/**
 * A sanitized post header for building a new fixture when detection drifts:
 * class lists, tracking tokens and image URLs are stripped; referenced SVG
 * symbols and the ancestor chain are appended because the detectors use them.
 */
export function getBlockerSample(): string | null {
  const pick = (refs: WeakRef<Element>[]) =>
    refs.map(r => r.deref()).find(el => el && el.isConnected && !el.closest(HIDDEN_SEL));
  let unit = pick(weakUnits) || pick(firstUnits);
  if (!unit) {
    const pn = document.querySelector(POST_ANCHOR_SEL);
    unit = pn ? findFeedUnit(pn, knownUnits) || pn.parentElement || undefined : undefined;
  }
  if (!unit) return null;
  return buildSample(unit, sampleHeader(unit), SAMPLE_MAX_CHARS);
}

function buildSample(unit: Element, part: Element, maxChars: number, note?: string): string {
  const parts: string[] = [
    `<!-- ScrollLearn blocker sample ${new Date().toISOString()} ${location.hostname}${location.pathname} -->`,
    ...(note ? [`<!-- note: ${note} -->`] : []),
    `<!-- health: ${JSON.stringify(getBlockerHealth())} -->`,
    `<!-- score: ${JSON.stringify(scoreFeedUnit(unit, { layout: true }))} -->`,
    `<!-- chain:\n${describeChain(unit).join('\n')}\n-->`,
    sanitizeClone(part).outerHTML,
  ];
  // Every <use>, not just label links: a moved label is what this sample is for.
  const refIds = new Set(referencedSymbolIds(part));
  for (const use of part.querySelectorAll('use')) {
    const id = symbolRefOf(use);
    if (id && refIds.size < 20) refIds.add(id);
  }
  for (const id of refIds) {
    const symbol = document.getElementById(id);
    if (symbol) {
      parts.push(`<!-- symbol #${id} (parent ${symbol.parentElement?.tagName.toLowerCase()}) -->`, sanitizeClone(symbol).outerHTML);
    } else {
      parts.push(`<!-- symbol #${id} not in DOM -->`);
    }
  }
  const out = parts.join('\n');
  return out.length > maxChars ? out.slice(0, maxChars) : out;
}

// ---------------------------------------------------------------------------
// Debug copy bars
// ---------------------------------------------------------------------------

const POST_SAMPLE_MAX_CHARS = 300_000;

// When no sibling post marks the boundary, fall back to the block around the
// post header so a missed ad can still be copied. The bar says so.
function fallbackCopyHost(pn: Element): Element | null {
  let cur: Element = pn;
  for (let i = 0; i < 12 && cur.parentElement && cur.parentElement !== document.body; i++) {
    if (cur.querySelector('[aria-haspopup="menu"]')) break;
    cur = cur.parentElement;
  }
  return cur.parentElement && cur.parentElement !== document.body ? cur.parentElement : cur;
}

/**
 * Put a "Copy post" bar on every visible post. Visible posts are by
 * definition the ones the blocker did not classify, so the user picks the
 * missed ads; the bar shows the score to explain why each stayed visible.
 */
function mountDebugCopyBars(s: Settings) {
  if (!s.blockerDebugCopyButtons || !document.body) return;
  const ctx: ScoreContext = { networkActors: activeNetworkActors(s), layout: true };
  for (const pn of document.querySelectorAll(POST_ANCHOR_SEL)) {
    if (pn.closest(`${HIDDEN_SEL}, [${COPY_HOST_ATTR}], ${NON_FEED_REGION_SEL}, ${OWN_UI_SEL}`)) continue;
    const unit = findFeedUnit(pn, knownUnits);
    const host = unit || fallbackCopyHost(pn);
    if (!host || host === document.body || host.closest(HIDDEN_SEL) || host.hasAttribute(COPY_HOST_ATTR)) continue;
    const score = scoreFeedUnit(host, ctx);
    const signals = score.signals.length > 0 ? `: ${score.signals.join(', ')}` : '';
    const label = `${unit ? '' : 'post boundary not found, '}ad score ${score.score}/${AD_SIGNAL_CONFIG.threshold}${signals}`;
    ensureCopyBar(host, label, () => buildSample(host, host, POST_SAMPLE_MAX_CHARS, label));
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function unhideAll() {
  removeCopyBars();
  for (const el of document.querySelectorAll(`[data-sl-hidden],.${HIDDEN_CLASS}`)) {
    (el as HTMLElement).style.removeProperty('display');
    el.removeAttribute('data-sl-hidden');
    el.removeAttribute('data-sl-ad-signals');
    el.classList.remove(HIDDEN_CLASS);
  }
  // Reset AI review tracking so the next scan re-evaluates every post with the
  // new settings (config hash may have changed). WeakSet has no .clear(), so
  // we reassign the binding to a fresh instance.
  aiReviewInFlight = new WeakSet<Element>();
  aiReviewResolved = new WeakSet<Element>();
  recheckUnits = new Set();
}

export function startBlocker(settings: Settings) {
  currentSettings = settings;
  installUrlChangeWatcher();
  if (currentUrlIgnored(settings)) {
    // Page is on the user's ignore list (e.g. facebook.com/messages); make sure
    // any prior run on this tab is fully torn down so nothing stays hidden.
    stopObserver();
    removeStyle();
    unhideAll();
    return;
  }
  const hostname = getHostname();
  injectOrUpdateStyle(buildCSS(settings, hostname));
  syncTap(settings);
  startObserver(settings);
  postToTap({ type: 'tap-hello' });
}

export function updateBlocker(settings: Settings) {
  currentSettings = settings;
  installUrlChangeWatcher();

  if (currentUrlIgnored(settings)) {
    stopObserver();
    removeStyle();
    unhideAll();
    return;
  }

  const hostname = getHostname();
  injectOrUpdateStyle(buildCSS(settings, hostname));
  syncTap(settings);

  if (!blockerObserver) {
    startObserver(settings);
    return;
  }

  // Remove all hidden markers (including inline style) so re-scan starts clean.
  unhideAll();

  // Re-scan the page with updated settings
  scanPage(settings);
  if (hostname.includes('facebook')) mountDebugCopyBars(settings);
}

export function stopBlocker() {
  stopObserver();
  removeStyle();
  currentSettings = null;

  unhideAll();
}

// ---------------------------------------------------------------------------
// SPA URL change watcher
// ---------------------------------------------------------------------------
// Facebook, Instagram, and YouTube swap content via history.pushState rather
// than full navigations. The page calls pushState in its own world, which the
// isolated content-script world cannot patch, so the URL is polled; the
// Navigation API event makes the common case instant. Without this the
// blocker keeps filtering after an in-app jump to an ignored page such as
// facebook.com/search or facebook.com/messages.

const URL_POLL_MS = 1000;

let urlWatcherInstalled = false;
let lastWatchedHref: string | null = null;

function reEvaluateForUrlChange() {
  if (!currentSettings) return;
  const href = window.location.href;
  if (href === lastWatchedHref) return;
  lastWatchedHref = href;

  if (currentUrlIgnored(currentSettings)) {
    stopObserver();
    removeStyle();
    unhideAll();
    return;
  }

  // Coming back to a non-ignored URL: re-inject CSS + observer if we tore down.
  // The tap config is re-sent too, because a tab that first loaded on an
  // ignored page never ran the tap handshake in startBlocker.
  if (!blockerObserver) {
    const hostname = getHostname();
    injectOrUpdateStyle(buildCSS(currentSettings, hostname));
    syncTap(currentSettings);
    startObserver(currentSettings);
    postToTap({ type: 'tap-hello' });
  }
}

function installUrlChangeWatcher() {
  lastWatchedHref = window.location.href;
  if (urlWatcherInstalled) return;
  urlWatcherInstalled = true;

  const nav = (window as Window & { navigation?: EventTarget }).navigation;
  nav?.addEventListener('currententrychange', reEvaluateForUrlChange);
  window.addEventListener('popstate', reEvaluateForUrlChange);
  window.addEventListener('hashchange', reEvaluateForUrlChange);
  window.setInterval(reEvaluateForUrlChange, URL_POLL_MS);
}
