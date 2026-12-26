// One "Block channel" button that moves into the card under the pointer, and
// the short notice with Undo.

import type { YtChannelRule } from '../../common/types';
import { ytRuleLabel } from '../../common/youtubeLanguage';
import { cardChannel, isInFilteredPlace, unitOf } from './cards';

const STYLE_ID = 'sl-yt-block-style';
const HOST_ATTR = 'data-sl-yt-block-host';
const NOTICE_MS = 6000;

const CSS = `
[${HOST_ATTR}] { position: relative !important; }
.sl-yt-block {
  position: absolute; right: 4px; bottom: 4px; z-index: 5;
  height: 28px; padding: 0 12px; border: 1px solid rgba(0, 0, 0, 0.15); border-radius: 14px;
  background: #ffffff; color: #0f0f0f; cursor: pointer;
  font: 500 12px/26px Roboto, Arial, sans-serif; white-space: nowrap;
}
.sl-yt-block:hover { background: #f2f2f2; }
.sl-yt-block:focus-visible, .sl-yt-notice button:focus-visible { outline: 2px solid #065fd4; outline-offset: 2px; }
html[dark] .sl-yt-block { background: #272727; color: #f1f1f1; border-color: rgba(255, 255, 255, 0.2); }
html[dark] .sl-yt-block:hover { background: #3f3f3f; }
.sl-yt-notice {
  position: fixed; left: 24px; bottom: 24px; z-index: 2200;
  display: flex; align-items: center; gap: 16px; max-width: calc(100vw - 48px); box-sizing: border-box;
  padding: 12px 16px; border-radius: 8px; background: #0f0f0f; color: #ffffff;
  font: 14px/20px Roboto, Arial, sans-serif; box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
}
html[dark] .sl-yt-notice { background: #f1f1f1; color: #0f0f0f; }
.sl-yt-notice button { border: 0; background: none; color: #3ea6ff; font: inherit; font-weight: 500; cursor: pointer; }
html[dark] .sl-yt-notice button { color: #065fd4; }
`;

export interface BlockButtonDeps {
  // Hides the cards at once. Resolves to false when the rule was not saved, in
  // which case the caller has already restored the cards.
  block(channel: YtChannelRule): Promise<boolean>;
  undo(channel: YtChannelRule): Promise<boolean>;
}

export interface BlockButton {
  start(): void;
  stop(): void;
}

export function createBlockButton(deps: BlockButtonDeps): BlockButton {
  let button: HTMLButtonElement | null = null;
  let host: Element | null = null;
  let notice: HTMLElement | null = null;
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;

  function detach() {
    button?.remove();
    host?.removeAttribute(HOST_ATTR);
    host = null;
  }

  function onEnter(event: Event) {
    const target = event.target;
    if (!(target instanceof Element) || !button) return;
    // YouTube plays a preview in a separate element above the card. The
    // pointer is still on the card for the user.
    if (target === button || target.closest('ytd-video-preview')) return;
    const unit = unitOf(target);
    if (unit && unit === host && button.isConnected) return;
    detach();
    if (!unit || !isInFilteredPlace(unit) || !cardChannel(unit)) return;
    host = unit;
    unit.setAttribute(HOST_ATTR, '');
    unit.append(button);
  }

  function onClick(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    // Read now, not on hover: YouTube can reuse the card under the pointer.
    const channel = host && cardChannel(host);
    detach();
    if (!channel) return;
    const label = ytRuleLabel(channel);
    const saved = deps.block(channel);
    showNotice(`Blocked ${label}.`, () => {
      void saved
        .then(() => deps.undo(channel))
        .then(ok => showNotice(ok ? `Unblocked ${label}.` : `Could not unblock ${label}. Reload the page.`));
    });
    void saved.then(ok => {
      if (!ok) showNotice(`Could not block ${label}. Reload the page and try again.`);
    });
  }

  function hideNotice() {
    if (noticeTimer !== null) clearTimeout(noticeTimer);
    noticeTimer = null;
    notice?.remove();
    notice = null;
  }

  function showNotice(message: string, undo?: () => void) {
    hideNotice();
    notice = document.createElement('div');
    notice.className = 'sl-yt-notice';
    notice.setAttribute('data-sl-own-ui', '');
    notice.setAttribute('role', 'status');
    const label = document.createElement('span');
    label.textContent = message;
    notice.append(label);
    if (undo) {
      const undoButton = document.createElement('button');
      undoButton.type = 'button';
      undoButton.textContent = 'Undo';
      undoButton.addEventListener('click', () => {
        hideNotice();
        undo();
      });
      notice.append(undoButton);
    }
    document.documentElement.append(notice);
    noticeTimer = setTimeout(hideNotice, NOTICE_MS);
  }

  return {
    start() {
      if (button) return;
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'sl-yt-block';
      button.textContent = 'Block channel';
      button.setAttribute('data-sl-own-ui', '');
      button.addEventListener('click', onClick);
      // The card reacts to a press before the click arrives.
      for (const type of ['pointerdown', 'mousedown', 'mouseup', 'keydown']) {
        button.addEventListener(type, event => event.stopPropagation());
      }
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = CSS;
      (document.head ?? document.documentElement).append(style);
      document.addEventListener('pointerover', onEnter, { capture: true, passive: true });
      // Keyboard users reach the button with Tab from the card's links.
      document.addEventListener('focusin', onEnter, true);
    },
    stop() {
      document.removeEventListener('pointerover', onEnter, true);
      document.removeEventListener('focusin', onEnter, true);
      detach();
      hideNotice();
      button = null;
      document.getElementById(STYLE_ID)?.remove();
    },
  };
}
