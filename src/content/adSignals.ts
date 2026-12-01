/**
 * Facebook ad signals.
 *
 * Pure DOM helpers (no chrome.* access) that decide whether a feed unit is an
 * ad. Facebook keeps changing how it renders the "Sponsored" / "Ad" label to
 * break blockers, so no single signal is trusted: each detector adds a weight
 * and the unit is an ad once the sum reaches AD_SIGNAL_CONFIG.threshold.
 * Losing one signal to a markup change then still leaves the others.
 */

export type AdSignal =
  | 'networkActor'
  | 'labelText'
  | 'svgSymbolLabel'
  | 'noPermalinkLabel'
  | 'attributionSrc'
  | 'ctaButton';

export const AD_SIGNAL_CONFIG = {
  threshold: 3,
  weights: {
    networkActor: 3,
    labelText: 3,
    svgSymbolLabel: 3,
    noPermalinkLabel: 2,
    attributionSrc: 2,
    ctaButton: 1,
  } satisfies Record<AdSignal, number>,
  // Long labels are distinctive enough to match in any leaf span.
  longLabels: ['sponsored', 'được tài trợ'],
  // Short labels collide with ordinary words, so they only count where
  // Facebook puts the label: inside a link or as a referenced accessible name.
  shortLabels: ['ad', 'quảng cáo'],
  ctaLabels: [
    'shop now', 'send message', 'learn more', 'sign up', 'book now', 'apply now',
    'order now', 'get offer', 'download', 'install now', 'contact us', 'subscribe',
    'watch more', 'get quote', 'call now', 'send whatsapp message', 'get directions',
    'mua ngay', 'gửi tin nhắn', 'tìm hiểu thêm', 'đăng ký', 'đặt ngay',
    'liên hệ với chúng tôi', 'gọi ngay', 'tải xuống', 'cài đặt ngay', 'nhận ưu đãi',
  ],
};

export const POST_ANCHOR_SEL = '[data-ad-rendering-role="profile_name"]';
const POST_MENU_SEL = '[aria-haspopup="menu"]';
const MAX_FEED_UNIT_DEPTH = 40;
// News Feed uses "FeedUnit_N"; profile and Page timelines use
// "TimelineFeedUnit_N".
const FEED_UNIT_PAGELET_RE = /FeedUnit_/;
// A post never contains a page landmark. Reaching one means the walk missed
// the post boundary, and any ancestor from here up holds the whole page.
const PAGE_LANDMARK_ROLES = new Set(['main', 'banner', 'navigation', 'complementary']);
const OUTBOUND_LINK_SEL =
  'a[href*="l.facebook.com/l.php"], a[attributionsrc], a[href*="//m.me/"], a[href*="wa.me/"]';
const FLEX_LABEL_SEL = 'span[style*="display: flex"], span[style*="display:flex"]';

/**
 * Strip invisible Unicode characters that Facebook injects to break text
 * matching (zero-width chars, word joiners, soft hyphens).
 */
export function stripInvisible(text: string): string {
  return text.replace(/[\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF\u00AD]/g, '');
}

export function normalizeLabel(text: string): string {
  return stripInvisible(text).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
}

function allLabels(): string[] {
  return [...AD_SIGNAL_CONFIG.longLabels, ...AD_SIGNAL_CONFIG.shortLabels];
}

export function isAdLabel(text: string, allowShort: boolean): boolean {
  const t = normalizeLabel(text);
  if (!t) return false;
  if (AD_SIGNAL_CONFIG.longLabels.includes(t)) return true;
  return allowShort && AD_SIGNAL_CONFIG.shortLabels.includes(t);
}

// The SVG label can carry a trailing separator ("Ad ·"), so accept a label
// followed by a non-letter. A following letter ("Adidas") is a different word.
function startsWithAdLabel(text: string): boolean {
  const t = normalizeLabel(text);
  for (const label of allLabels()) {
    if (t === label) return true;
    if (t.startsWith(label) && !/\p{L}/u.test(t.charAt(label.length))) return true;
  }
  return false;
}

/**
 * Reconstruct the visually rendered text from a flex container whose children
 * are single-character spans, some hidden by CSS and some reordered.
 *
 * Facebook stacks all decoy characters at the same left coordinate (a "pile")
 * while visible characters receive distinct, sequential left positions. The
 * first visible character sits in the pile; it is the one whose right edge
 * touches the second character. Requires layout (getBoundingClientRect).
 */
export function reconstructVisibleText(container: HTMLElement): string {
  const children = container.children;
  if (children.length === 0) return '';

  type CharItem = { char: string; left: number; right: number };
  const items: CharItem[] = [];
  for (let i = 0; i < children.length; i++) {
    const span = children[i] as HTMLElement;
    const text = span.textContent || '';
    if (text.length !== 1) continue;
    const rect = span.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    items.push({ char: text, left: rect.left, right: rect.left + rect.width });
  }
  if (items.length === 0) return '';

  const groups = new Map<number, CharItem[]>();
  for (const item of items) {
    let matched = false;
    for (const [key, group] of groups) {
      if (Math.abs(item.left - key) < 0.5) {
        group.push(item);
        matched = true;
        break;
      }
    }
    if (!matched) groups.set(item.left, [item]);
  }

  let pileKey = 0;
  let pileSize = 0;
  for (const [key, group] of groups) {
    if (group.length > pileSize) {
      pileSize = group.length;
      pileKey = key;
    }
  }

  // No clear pile: legacy containers whose decoys have zero width and were
  // already filtered above.
  if (pileSize < 3) {
    items.sort((a, b) => a.left - b.left);
    return items.map(c => c.char).join('');
  }

  const pile = groups.get(pileKey)!;
  const distinct: CharItem[] = [];
  for (const [key, group] of groups) {
    if (Math.abs(key - pileKey) >= 0.5) distinct.push(...group);
  }
  distinct.sort((a, b) => a.left - b.left);
  if (distinct.length === 0) return '';

  const firstDistinctLeft = distinct[0].left;
  let bestFirst: CharItem | null = null;
  let bestDiff = Infinity;
  for (const item of pile) {
    const diff = Math.abs(item.right - firstDistinctLeft);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestFirst = item;
    }
  }

  const result: string[] = [];
  if (bestFirst && bestDiff < 2) result.push(bestFirst.char);
  for (const item of distinct) result.push(item.char);
  return result.join('');
}

export function isFlexLabelContainer(el: Element): boolean {
  const n = el.children.length;
  return n >= 8 && n <= 80;
}

// ---------------------------------------------------------------------------
// Feed-unit boundary
// ---------------------------------------------------------------------------

/**
 * A post header carries the author block and the post's own actions menu.
 * A shared post's inner attachment has an author block but no actions menu,
 * and comments have menus but no author block, so neither counts as a post.
 */
export function isPostLike(el: Element): boolean {
  if (el.hasAttribute('aria-posinset')) return true;
  const hasAnchor = el.matches(POST_ANCHOR_SEL) || el.querySelector(POST_ANCHOR_SEL) !== null;
  return hasAnchor && el.querySelector(POST_MENU_SEL) !== null;
}

/**
 * Walk up from any element inside a post to the post's feed-level container.
 *
 * The boundary is the level whose siblings are other posts. Nested
 * [role="article"] elements are comments, not post boundaries, so they no
 * longer cut the walk short. Returns null rather than guessing when no
 * boundary is found (for example the only post loaded so far), because a
 * guess near the top of the page would hide the whole column.
 */
export function findFeedUnit(start: Element, known?: WeakSet<Element>): Element | null {
  const doc = start.ownerDocument;
  let cur: Element | null = start;
  for (let i = 0; cur && i < MAX_FEED_UNIT_DEPTH; i++) {
    if (cur === doc.body || cur === doc.documentElement) return null;
    if (PAGE_LANDMARK_ROLES.has(cur.getAttribute('role') || '')) return null;
    if (known?.has(cur)) return cur;
    const parent: Element | null = cur.parentElement;
    if (!parent) return null;
    if (parent.getAttribute('role') === 'feed') return cur;
    if (cur.hasAttribute('aria-posinset')) return cur;
    if (FEED_UNIT_PAGELET_RE.test(cur.getAttribute('data-pagelet') || '')) return cur;
    if (isPostLike(cur)) {
      for (const sib of parent.children) {
        if (sib !== cur && isPostLike(sib)) return cur;
      }
    }
    cur = parent;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Signals
// ---------------------------------------------------------------------------

export interface ScoreContext {
  // Normalized advertiser names from sponsored GraphQL edges.
  networkActors?: ReadonlySet<string>;
  // Allow getBoundingClientRect-based flex label reconstruction.
  layout?: boolean;
}

export interface AdScore {
  score: number;
  signals: AdSignal[];
}

export function normalizeActorName(name: string): string {
  return normalizeLabel(name);
}

export function profileNames(unit: Element): string[] {
  const out: string[] = [];
  const nodes = unit.matches(POST_ANCHOR_SEL) ? [unit] : Array.from(unit.querySelectorAll(POST_ANCHOR_SEL));
  for (const pn of nodes) {
    const name = normalizeActorName(pn.textContent || '');
    if (name) out.push(name);
  }
  return out;
}

export function hasNetworkActor(unit: Element, actors: ReadonlySet<string> | undefined): boolean {
  if (!actors || actors.size === 0) return false;
  return profileNames(unit).some(n => actors.has(n));
}

export function symbolRefOf(use: Element): string {
  const ref =
    use.getAttribute('href') ||
    use.getAttribute('xlink:href') ||
    use.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
    '';
  return ref.startsWith('#') ? ref.slice(1) : '';
}

/** Ids of the <symbol> elements referenced by label links inside `root`. */
export function referencedSymbolIds(root: Element): string[] {
  const ids: string[] = [];
  for (const use of root.querySelectorAll('a use')) {
    const id = symbolRefOf(use);
    if (id) ids.push(id);
  }
  return ids;
}

/**
 * The label is drawn by <use href="#SvgWml..."> pointing at a shared
 * <symbol>; the readable word lives in that symbol, not near the post.
 */
export function hasSvgSymbolLabel(unit: Element): boolean {
  const doc = unit.ownerDocument;
  for (const use of unit.querySelectorAll('a use')) {
    const id = symbolRefOf(use);
    if (!id) continue;
    const symbol = doc.getElementById(id);
    if (!symbol) continue;
    const text = symbol.textContent || symbol.getAttribute('aria-label') || '';
    if (startsWithAdLabel(text)) return true;
  }
  return false;
}

/**
 * An ad has no permalink, so its label link points back at the current page
 * ("?__cft__..."), opens in a new tab, and holds the drawn label. Organic
 * timestamps link to /posts/, /permalink/ or /groups/.../posts/.
 */
export function hasNoPermalinkLabel(unit: Element): boolean {
  for (const a of unit.querySelectorAll('a[href^="?"][target="_blank"]')) {
    if (a.querySelector('use, svg')) return true;
    if (isAdLabel(a.textContent || '', true)) return true;
  }
  return false;
}

/** Attribution Reporting API: Facebook sets attributionsrc only on ad links. */
export function hasAttributionSrc(unit: Element): boolean {
  return unit.querySelector('a[attributionsrc]') !== null;
}

export function hasCtaButton(unit: Element): boolean {
  if (!unit.querySelector(OUTBOUND_LINK_SEL)) return false;
  const ctas = AD_SIGNAL_CONFIG.ctaLabels;
  for (const el of unit.querySelectorAll('[role="button"], a[role="link"]')) {
    if (el.closest('[role="article"]') && el.closest('[role="article"]') !== unit) continue;
    const label = el.getAttribute('aria-label');
    if (label && ctas.includes(normalizeLabel(label))) return true;
    const text = normalizeLabel(el.textContent || '');
    if (text && text.length <= 40 && ctas.includes(text)) return true;
    for (const span of el.querySelectorAll('span')) {
      if (span.querySelector('span')) continue;
      if (ctas.includes(normalizeLabel(span.textContent || ''))) return true;
    }
  }
  return false;
}

/**
 * Older label renderings: aria-label on the label link, aria-labelledby
 * pointing at a clean screen-reader node, plain link text, or (with layout)
 * the obfuscated flex row of single-character spans.
 */
export function hasLabelText(unit: Element, layout = false): boolean {
  const doc = unit.ownerDocument;

  for (const a of unit.querySelectorAll('a[aria-label]')) {
    if (isAdLabel(a.getAttribute('aria-label') || '', true)) return true;
  }

  for (const el of unit.querySelectorAll('[aria-labelledby]')) {
    const ids = (el.getAttribute('aria-labelledby') || '').split(/\s+/);
    for (const id of ids) {
      if (!id) continue;
      const labelEl = doc.getElementById(id);
      if (labelEl && isAdLabel(labelEl.textContent || '', true)) return true;
    }
  }

  for (const el of unit.querySelectorAll('a[role="link"] span, a span[dir="auto"], span[dir="auto"]')) {
    if (el.querySelector('span')) continue;
    const inLink = el.closest('a') !== null;
    if (isAdLabel(el.textContent || '', inLink)) return true;
  }

  if (layout) {
    for (const container of unit.querySelectorAll<HTMLElement>(FLEX_LABEL_SEL)) {
      if (!isFlexLabelContainer(container)) continue;
      if (isAdLabel(reconstructVisibleText(container), true)) return true;
    }
  }
  return false;
}

/**
 * Score a feed unit. Cheap, layout-free signals run first and the walk stops
 * as soon as the threshold is reached.
 */
export function scoreFeedUnit(unit: Element, ctx: ScoreContext = {}): AdScore {
  const { weights, threshold } = AD_SIGNAL_CONFIG;
  const result: AdScore = { score: 0, signals: [] };
  const checks: Array<[AdSignal, () => boolean]> = [
    ['networkActor', () => hasNetworkActor(unit, ctx.networkActors)],
    ['svgSymbolLabel', () => hasSvgSymbolLabel(unit)],
    ['noPermalinkLabel', () => hasNoPermalinkLabel(unit)],
    ['attributionSrc', () => hasAttributionSrc(unit)],
    ['labelText', () => hasLabelText(unit, ctx.layout)],
    ['ctaButton', () => hasCtaButton(unit)],
  ];
  for (const [signal, check] of checks) {
    if (!check()) continue;
    result.score += weights[signal];
    result.signals.push(signal);
    if (result.score >= threshold) break;
  }
  return result;
}

export function isAdScore(score: AdScore): boolean {
  return score.score >= AD_SIGNAL_CONFIG.threshold;
}
