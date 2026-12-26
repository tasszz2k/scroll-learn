import { findUsClip, isRefusal, type CambridgeFetchRequest, type CambridgeFetchResult } from '../common/pronAudio/cambridge';
import type { Message, Response } from '../common/types';

function toBase64(buffer: ArrayBuffer): string {
  let binary = '';
  for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function showNotice(text: string): void {
  const note = document.createElement('div');
  note.textContent = text;
  note.setAttribute('role', 'status');
  note.style.cssText =
    'position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#1f2937;color:#fff;' +
    'padding:10px 14px;border-radius:8px;font:13px/1.4 system-ui,sans-serif';
  document.documentElement.appendChild(note);
  setTimeout(() => note.remove(), 3500);
}

// The load-time capture and a preload request ask for the same clip.
const saves = new Map<string, Promise<CambridgeFetchResult>>();

function saveOnce(found: { word: string; src: string }): Promise<CambridgeFetchResult> {
  const pending = saves.get(found.src) ?? saveClip(found);
  saves.set(found.src, pending);
  return pending;
}

async function saveClip(found: { word: string; src: string }): Promise<CambridgeFetchResult> {
  // Same origin as the page, which is the only way Cambridge serves the file.
  const res = await fetch(new URL(found.src, location.origin).href);
  if (!res.ok) return res.status === 404 ? 'missing' : 'blocked';
  const message: Message = {
    type: 'save_cambridge_clip',
    word: found.word,
    base64: toBase64(await res.arrayBuffer()),
    mime: res.headers.get('content-type') ?? '',
  };
  const reply: Response<unknown> = await chrome.runtime.sendMessage(message);
  return reply?.ok ? 'saved' : 'missing';
}

// Preload opens each word page in its tab, then asks about the loaded page.
async function readPage(word: string): Promise<CambridgeFetchResult> {
  const found = findUsClip(document, word);
  if (found) return saveOnce(found);
  const [nav] = performance.getEntriesByType('navigation') as (PerformanceNavigationTiming & {
    responseStatus?: number;
  })[];
  return isRefusal(nav?.responseStatus) ? 'blocked' : 'missing';
}

chrome.runtime.onMessage.addListener((message: CambridgeFetchRequest, _sender, sendResponse) => {
  if (message?.type !== 'cambridge_fetch_word') return false;
  readPage(message.word)
    .catch((): CambridgeFetchResult => 'blocked')
    .then(sendResponse);
  return true;
});

async function capture(): Promise<void> {
  const found = findUsClip(document);
  if (found && (await saveOnce(found)) === 'saved') {
    showNotice(`ScrollLearn saved the US sound for "${found.word}"`);
  }
}

// An extension reload invalidates this context; there is nothing to recover.
capture().catch(() => {});
