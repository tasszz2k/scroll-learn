// Hides Vietnamese video cards. Everything is decided inside the
// MutationObserver callback, which runs before the browser paints, so a card
// that arrives with its title is never seen.

import type { YtDecision, YtMatcher, YtVideoInfo } from '../../common/youtubeLanguage';
import { UNIT_SEL, createUnitLookup, isInFilteredPlace, readCard, unitOf } from './cards';

export const LANG_ATTR = 'data-sl-yt-lang';
const HOLD_ATTR = 'data-sl-yt-hold';
const STYLE_ID = 'sl-yt-lang-style';

// A card without a title stays invisible for this long. After that it is
// shown, so a YouTube layout change cannot blank the page.
export const TITLE_WAIT_MS = 1000;

export const GUARD_HIDDEN = 60;
// "Few visible": at most one visible card for every ten hidden ones.
const GUARD_RATIO = 10;

// Sections that keep their heading when every card in them is hidden.
const SHELF_SEL = 'ytd-reel-shelf-renderer, ytd-rich-section-renderer, ytd-shelf-renderer, grid-shelf-view-model';
const LIST_SEL = 'ytd-rich-grid-renderer, ytd-section-list-renderer, ytd-watch-next-secondary-results-renderer';
// Comments load in large trees and never hold a card.
const SKIP_TAGS = new Set(['YTD-COMMENTS', 'YTD-COMMENT-THREAD-RENDERER', 'YTD-COMMENT-VIEW-MODEL']);

const CSS = `
[${LANG_ATTR}="hide"], [${LANG_ATTR}="shelf"] { display: none !important; }
[${LANG_ATTR}="wait"] { visibility: hidden !important; }
[${HOLD_ATTR}] ytd-continuation-item-renderer { display: none !important; }
.sl-yt-more {
  display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 12px;
  margin: 24px 16px; color: #0f0f0f; font: 14px/20px Roboto, Arial, sans-serif;
}
.sl-yt-more button {
  border: 0; border-radius: 18px; padding: 0 16px; height: 36px; cursor: pointer;
  background: rgba(0, 0, 0, 0.05); color: inherit; font: 500 14px/36px Roboto, Arial, sans-serif;
}
html[dark] .sl-yt-more { color: #f1f1f1; }
html[dark] .sl-yt-more button { background: rgba(255, 255, 255, 0.1); }
`;

// blocker.ts hides the Shorts shelf but not the section around it, which still
// ends its grid row. Rows are full on a normal page, so nobody sees that. With
// hidden cards it would leave a gap before every section.
const SHORTS_SECTION_CSS = `
ytd-rich-section-renderer:has(> #content > ytd-rich-shelf-renderer[is-shorts]) { display: none !important; }
`;

interface CardState {
  signature: string;
  title: string;
  hidden: boolean;
  // Debug only: the frame in which this title was first left visible.
  shownFrame: number;
}

interface DebugStats {
  checked: number; // Decisions made. An unchanged card is read but not decided.
  hidden: number;
  lateHides: number;
  longestBatchMs: number;
  longestBatchCards: number;
  batches: number;
}

interface DebugEntry {
  info: YtVideoInfo;
  decision: YtDecision;
  late: boolean;
}

export interface CardFilterDeps {
  // Called for each newly hidden card, so the cover knows this video before
  // autoplay opens it.
  onHidden(videoId: string, info: YtVideoInfo): void;
}

export interface CardFilterOptions {
  debug: boolean;
  shortsHidden: boolean;
}

export interface CardFilter {
  start(matcher: YtMatcher, options: CardFilterOptions): void;
  update(matcher: YtMatcher, options: CardFilterOptions): void;
  navigated(): void;
  stop(): void;
}

// Counts what the user has on the current page. YouTube keeps the previous
// pages in the document with the hidden attribute.
export function countHidden(): number {
  let count = 0;
  for (const el of document.querySelectorAll(`[${LANG_ATTR}="hide"]`)) {
    if (!el.closest('ytd-page-manager > [hidden]')) count++;
  }
  return count;
}

export function createCardFilter(deps: CardFilterDeps): CardFilter {
  let matcher: YtMatcher | null = null;
  let observer: MutationObserver | null = null;
  let states = new WeakMap<Element, CardState>();
  // Verdicts per list since the last navigation or "Load more". Counted here,
  // because counting the cards in the page costs more than deciding them.
  let tallies = new WeakMap<Element, { hidden: number; visible: number }>();
  const waiting = new Map<Element, number>();
  let waitTimer: ReturnType<typeof setTimeout> | null = null;

  let stats: DebugStats | null = null;
  let frame = 0;
  let frameRequest = 0;

  function onMutations(records: MutationRecord[]) {
    const startedAt = stats ? performance.now() : 0;
    const units = new Set<Element>();
    const scanned = new Set<Element>();
    const lookUp = createUnitLookup();

    for (const record of records) {
      const node = record.target;
      const target = node.nodeType === Node.ELEMENT_NODE ? (node as Element) : node.parentElement;
      if (!target) continue;
      const unit = lookUp(target);
      if (unit) {
        units.add(unit);
        continue;
      }
      for (const added of record.addedNodes) {
        if (added.nodeType === Node.ELEMENT_NODE) collectUnits(added as Element, units, scanned, lookUp);
      }
    }
    if (units.size > 0) evaluate(units, false, startedAt);
  }

  function collectUnits(
    root: Element,
    out: Set<Element>,
    scanned: Set<Element>,
    lookUp: (el: Element) => Element | null,
  ) {
    if (!root.isConnected || SKIP_TAGS.has(root.tagName)) return;
    // A new section is reported once for itself and again for every wrapper
    // that was filled later. The first scan already saw all of them.
    for (let el: Element | null = root; el; el = el.parentElement) if (scanned.has(el)) return;
    scanned.add(root);
    if (root.matches(UNIT_SEL)) {
      out.add(root);
      return;
    }
    if (!root.firstElementChild) return;
    for (const el of root.querySelectorAll(UNIT_SEL)) {
      const unit = lookUp(el);
      if (unit) out.add(unit);
    }
  }

  function scan(force: boolean) {
    const startedAt = stats ? performance.now() : 0;
    const units = new Set<Element>();
    collectUnits(document.documentElement, units, new Set(), createUnitLookup());
    if (units.size > 0) evaluate(units, force, startedAt);
  }

  // `force` decides again although the card did not change, because the rules
  // did. All reads finish before the first write, so a batch costs at most one
  // style recalculation.
  function evaluate(units: Set<Element>, force: boolean, startedAt: number) {
    if (!matcher) return;
    const writes: { unit: Element; value: 'hide' | 'wait' | null }[] = [];
    const shelves = new Set<Element>();
    const lists = new Set<Element>();
    const remembered: { videoId: string; info: YtVideoInfo }[] = [];
    const log: DebugEntry[] = [];

    for (const unit of units) {
      if (!unit.isConnected || !isInFilteredPlace(unit)) continue;
      const before = states.get(unit);
      const read = readCard(unit);
      if (!read) {
        if (before) {
          states.delete(unit);
          waiting.delete(unit);
          writes.push({ unit, value: null });
        }
        continue;
      }

      const { info, videoId } = read;
      const signature = [info.title, info.channelName, info.channelHandle, info.channelId, videoId].join('\n');
      if (before && before.signature === signature && !force) continue;

      const ready = info.title !== '' || (read.isChannelCard && !!info.channelName);
      if (!ready) {
        // A forced pass must not restart the wait of a card that was given up.
        if (before?.signature === signature) continue;
        // A hidden card that YouTube empties for reuse stays hidden meanwhile.
        const hidden = before?.hidden ?? false;
        states.set(unit, { signature, title: '', hidden, shownFrame: -1 });
        waiting.set(unit, Date.now() + TITLE_WAIT_MS);
        if (!hidden) writes.push({ unit, value: 'wait' });
        continue;
      }

      const decision = matcher.decide(info);
      const wasWaiting = waiting.delete(unit);
      const hidden = decision.hide;
      const sameTitle = before?.title === info.title;
      const state: CardState = {
        signature,
        title: info.title,
        hidden,
        shownFrame: hidden ? -1 : sameTitle && before && !before.hidden ? before.shownFrame : frame,
      };
      states.set(unit, state);

      if (stats) {
        // Late means that this same title was visible in an earlier frame. A
        // forced pass is a user action (new rules), not a miss.
        const seen = sameTitle && !!before && !before.hidden && before.shownFrame >= 0 && before.shownFrame < frame;
        log.push({ info, decision, late: hidden && seen && !force });
      }

      if (hidden && videoId) remembered.push({ videoId, info });
      if (hidden !== (before?.hidden ?? false) || wasWaiting) {
        writes.push({ unit, value: hidden ? 'hide' : null });
      }
      const list = unit.closest(LIST_SEL);
      if (list) {
        const tally = tallies.get(list) ?? { hidden: 0, visible: 0 };
        tally[hidden ? 'hidden' : 'visible']++;
        tallies.set(list, tally);
        if (hidden) lists.add(list);
      }
      const shelf = unit.closest(SHELF_SEL);
      if (shelf && (hidden || shelf.hasAttribute(LANG_ATTR))) shelves.add(shelf);
    }

    for (const { unit, value } of writes) {
      if (value) unit.setAttribute(LANG_ATTR, value);
      else unit.removeAttribute(LANG_ATTR);
    }
    for (const shelf of shelves) updateShelf(shelf);
    for (const list of lists) checkGuard(list);
    for (const { videoId, info } of remembered) deps.onHidden(videoId, info);
    armWaitTimer();

    if (stats && log.length > 0) report(log, units.size, performance.now() - startedAt);
  }

  function outerUnits(root: Element): Set<Element> {
    const units = new Set<Element>();
    for (const el of root.querySelectorAll(UNIT_SEL)) {
      const unit = unitOf(el);
      if (unit) units.add(unit);
    }
    return units;
  }

  // Without this, a shelf with only hidden cards leaves an empty heading.
  function updateShelf(shelf: Element) {
    let any = false;
    for (const unit of outerUnits(shelf)) {
      if (!states.get(unit)?.hidden) {
        shelf.removeAttribute(LANG_ATTR);
        return;
      }
      any = true;
    }
    if (any) shelf.setAttribute(LANG_ATTR, 'shelf');
  }

  // When nearly every result is hidden, the "load more" element never leaves
  // the screen and YouTube would load pages without end.
  function checkGuard(list: Element) {
    if (!list.hasAttribute(HOLD_ATTR)) {
      const { hidden, visible } = tallies.get(list)!;
      if (hidden < GUARD_HIDDEN || visible * GUARD_RATIO > hidden) return;
      list.setAttribute(HOLD_ATTR, '');
    }
    showGuard(list);
  }

  function showGuard(list: Element) {
    let box = list.querySelector('.sl-yt-more');
    if (!box) {
      box = document.createElement('div');
      box.className = 'sl-yt-more';
      box.setAttribute('data-sl-own-ui', '');
      const text = document.createElement('span');
      text.setAttribute('role', 'status');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Load more';
      button.addEventListener('click', () => {
        tallies.delete(list);
        releaseGuard(list);
      });
      box.append(text, button);
      // Beside #contents, not in it: YouTube manages the children of #contents.
      list.append(box);
    }
    const count = list.querySelectorAll(`[${LANG_ATTR}="hide"]`).length;
    box.firstElementChild!.textContent = `Hid ${count} Vietnamese videos.`;
  }

  function releaseGuard(list: Element) {
    list.removeAttribute(HOLD_ATTR);
    list.querySelector('.sl-yt-more')?.remove();
  }

  function releaseGuards() {
    for (const list of document.querySelectorAll(`[${HOLD_ATTR}]`)) releaseGuard(list);
    tallies = new WeakMap();
  }

  function armWaitTimer() {
    if (waitTimer !== null || waiting.size === 0) return;
    const next = Math.min(...waiting.values());
    waitTimer = setTimeout(showOverdue, Math.max(0, next - Date.now()));
  }

  function showOverdue() {
    waitTimer = null;
    const now = Date.now();
    for (const [unit, deadline] of waiting) {
      if (deadline > now) continue;
      waiting.delete(unit);
      const state = states.get(unit);
      if (state) states.set(unit, { ...state, hidden: false });
      unit.removeAttribute(LANG_ATTR);
    }
    armWaitTimer();
  }

  // Runs after the clock stops, because the console is slower than the filter.
  function report(log: DebugEntry[], cards: number, ms: number) {
    if (!stats) return;
    stats.batches++;
    stats.checked += log.length;
    if (ms > stats.longestBatchMs) {
      stats.longestBatchMs = ms;
      stats.longestBatchCards = cards;
    }
    for (const { info, decision, late } of log) {
      if (decision.hide) stats.hidden++;
      if (late) stats.lateHides++;
      const verdict = `${decision.hide ? 'hide' : 'show'}${late ? ' LATE' : ''}`;
      console.debug(`[ScrollLearn yt] ${verdict}`, decision.reason, decision.match ?? '', info);
    }
    console.debug('[ScrollLearn yt] batch', { cards, decided: log.length, ms: Number(ms.toFixed(2)) }, { ...stats });
  }

  function setDebug(on: boolean) {
    if (on === (stats !== null)) return;
    cancelAnimationFrame(frameRequest);
    stats = on
      ? { checked: 0, hidden: 0, lateHides: 0, longestBatchMs: 0, longestBatchCards: 0, batches: 0 }
      : null;
    if (!on) return;
    const tick = () => {
      frame++;
      frameRequest = requestAnimationFrame(tick);
    };
    frameRequest = requestAnimationFrame(tick);
  }

  function applyOptions({ debug, shortsHidden }: CardFilterOptions) {
    setDebug(debug);
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      // <head> may not exist yet at document_start.
      (document.head ?? document.documentElement).append(style);
    }
    style.textContent = shortsHidden ? CSS + SHORTS_SECTION_CSS : CSS;
  }

  // Cards that are already on the page when the filter starts were painted
  // without it. Debug mode reports them as late.
  function countLateStart() {
    if (!stats) return;
    if (performance.getEntriesByType('paint').length === 0) return;
    stats.lateHides += countHidden();
  }

  return {
    start(nextMatcher, options) {
      matcher = nextMatcher;
      applyOptions(options);
      observer = new MutationObserver(onMutations);
      // No attributes: YouTube changes the title text whenever it reuses a
      // card, and href or title attributes would add thousands of records.
      observer.observe(document, { childList: true, subtree: true, characterData: true });
      scan(false);
      countLateStart();
    },
    update(nextMatcher, options) {
      matcher = nextMatcher;
      applyOptions(options);
      releaseGuards();
      scan(true);
    },
    navigated() {
      releaseGuards();
      scan(false);
    },
    stop() {
      observer?.disconnect();
      observer = null;
      matcher = null;
      setDebug(false);
      if (waitTimer !== null) clearTimeout(waitTimer);
      waitTimer = null;
      waiting.clear();
      releaseGuards();
      states = new WeakMap();
      for (const el of document.querySelectorAll(`[${LANG_ATTR}]`)) el.removeAttribute(LANG_ATTR);
      document.getElementById(STYLE_ID)?.remove();
    },
  };
}
