// Collapsible chat list: marks the list pane and keeps a small edge handle on
// the chat pane's left border to fold the list away and bring it back.
//
// The handle is a fixed-position element on <html>, placed from the chat
// pane's box, rather than a child of Facebook's React tree, so React's
// re-renders never drop or trip over it.

import { LIST_PANE, findListPane } from './marks';

const HIDDEN = 'data-sl-list-hidden';
const PEEK = 'data-sl-list-peek';
const TOGGLE_ID = 'sl-msgr-list-toggle';
const CHEVRON = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.5 4 6l3.5 3.5"/></svg>';
// Narrower than this, Facebook's list is its avatar-only column (or gone),
// which cannot be read or moved through.
const MIN_LIST_WIDTH = 200;

let onToggle: (() => void) | null = null;

export type ListMode = 'visible' | 'peek' | 'missing';

export interface ListState {
  hasPane: boolean;
  display: string;
  width: number;
  hiddenBySetting: boolean;
}

// 'peek' means the pane is in the page but cannot be used where it is: our
// setting folded it, or a narrow window made Facebook hide or shrink it.
export function listMode(s: ListState): ListMode {
  if (!s.hasPane) return 'missing';
  if (s.hiddenBySetting || s.display === 'none' || s.width < MIN_LIST_WIDTH) return 'peek';
  return 'visible';
}

function currentListMode(): ListMode {
  const pane = findListPane();
  return listMode({
    hasPane: pane !== null,
    display: pane ? getComputedStyle(pane).display : 'none',
    width: pane ? pane.getBoundingClientRect().width : 0,
    hiddenBySetting: document.documentElement.hasAttribute(HIDDEN),
  });
}

export function isListPeeking(): boolean {
  return document.documentElement.hasAttribute(PEEK);
}

export function listUsable(): boolean {
  return isListPeeking() || currentListMode() === 'visible';
}

export function canPeekList(): boolean {
  return currentListMode() !== 'missing';
}

let peekPane: Element | null = null;
let peekPath = '';

// Deferred: focus moves to <body> for a moment between two elements, and a
// window switch also fires focusout, neither of which should close the list.
function onPeekFocusOut() {
  window.setTimeout(() => {
    if (!isListPeeking() || !document.hasFocus()) return;
    const active = document.activeElement;
    if (active && peekPane?.contains(active)) return;
    if (active?.id === TOGGLE_ID) return;
    setListPeek(false);
  }, 0);
}

function onPeekPointerDown(event: PointerEvent) {
  const target = event.target as Element | null;
  if (!target || peekPane?.contains(target) || target.closest(`#${TOGGLE_ID}`)) return;
  setListPeek(false);
}

// Shows the list pane over the chat until focus or a click leaves it, or a
// chat opens. It never touches the saved hide setting.
export function setListPeek(on: boolean) {
  const root = document.documentElement;
  if (on === root.hasAttribute(PEEK)) return;
  peekPane?.removeEventListener('focusout', onPeekFocusOut);
  document.removeEventListener('pointerdown', onPeekPointerDown, true);
  peekPane = null;
  root.toggleAttribute(PEEK, on);
  if (on) {
    peekPane = findListPane();
    peekPath = location.pathname;
    peekPane?.addEventListener('focusout', onPeekFocusOut);
    document.addEventListener('pointerdown', onPeekPointerDown, true);
  }
  const button = document.getElementById(TOGGLE_ID);
  if (button) updateToggle(button as HTMLButtonElement);
  requestAnimationFrame(() => requestAnimationFrame(place));
}

function ensureToggle(): HTMLButtonElement {
  let button = document.getElementById(TOGGLE_ID) as HTMLButtonElement | null;
  if (!button) {
    button = document.createElement('button');
    button.id = TOGGLE_ID;
    button.type = 'button';
    button.innerHTML = CHEVRON;
    button.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      onToggleClick();
    });
  }
  if (button.parentElement !== document.documentElement) document.documentElement.append(button);
  return button;
}

// Facebook hid or shrank the list (narrow window) while our setting keeps it
// shown: flipping the setting would change nothing, so the handle peeks.
function facebookHidList(): boolean {
  return !document.documentElement.hasAttribute(HIDDEN) && currentListMode() === 'peek';
}

function onToggleClick() {
  if (isListPeeking()) setListPeek(false);
  else if (facebookHidList()) setListPeek(true);
  else onToggle?.();
}

function updateToggle(button: HTMLButtonElement) {
  const hidden = document.documentElement.hasAttribute(HIDDEN);
  const show = !isListPeeking() && (hidden || facebookHidList());
  const label = show ? 'Show chat list' : 'Hide chat list';
  if (button.title !== label) {
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  button.setAttribute('aria-pressed', String(hidden));
  button.toggleAttribute('data-show', show);
}

function placeToggle(button: HTMLElement) {
  const main = document.querySelector('[role="main"]');
  const box = main?.getBoundingClientRect();
  if (!box || box.width === 0) {
    button.style.display = 'none';
    return;
  }
  // While peeking, the list covers the chat's left edge; sit on the list's.
  const pane = isListPeeking() ? peekPane?.getBoundingClientRect() : null;
  button.style.removeProperty('display');
  button.style.left = `${pane && pane.width > 0 ? pane.right : box.left}px`;
  button.style.top = `${box.top + box.height / 2}px`;
}

function place() {
  const button = document.getElementById(TOGGLE_ID);
  if (button) placeToggle(button);
}

let resizeListening = false;

export function syncChatList(hidden: boolean, toggle: () => void) {
  onToggle = toggle;
  const list = findListPane();
  if (list && !list.hasAttribute(LIST_PANE)) {
    document.querySelector(`[${LIST_PANE}]`)?.removeAttribute(LIST_PANE);
    list.setAttribute(LIST_PANE, '');
  }
  const root = document.documentElement;
  const changed = root.hasAttribute(HIDDEN) !== hidden;
  root.toggleAttribute(HIDDEN, hidden);
  // A chat opened from the peeking list (a click, or Facebook's own
  // navigation): the list has done its job.
  if (isListPeeking() && location.pathname !== peekPath) setListPeek(false);

  const button = ensureToggle();
  updateToggle(button);
  placeToggle(button);
  // The chat pane moves once the list folds; place again after layout.
  if (changed) requestAnimationFrame(() => requestAnimationFrame(place));
  if (!resizeListening) {
    resizeListening = true;
    window.addEventListener('resize', place, { passive: true });
  }
}

export function removeChatList() {
  setListPeek(false);
  onToggle = null;
  document.documentElement.removeAttribute(HIDDEN);
  document.getElementById(TOGGLE_ID)?.remove();
  if (resizeListening) {
    resizeListening = false;
    window.removeEventListener('resize', place);
  }
}
