// Cambridge answers 403 to every request from an extension origin, so clips
// cannot be resolved like the other sources. A content script reads them from
// a page the learner opened and hands them to the background to cache.

import { normalizeWord } from './sources';
import type { PronStore } from './store';

const WORD_RE = /^[a-z'-]+$/;
const MIN_BYTES = 1000;
const MAX_BYTES = 500_000;

// Affix entries such as "-ship" share the page but are not the word.
function isWord(word: string): boolean {
  return WORD_RE.test(word) && !word.startsWith('-') && !word.endsWith('-');
}

// Sent by the dashboard to the Cambridge tab during a preload.
export interface CambridgeFetchRequest {
  type: 'cambridge_fetch_word';
  word: string;
}

export type CambridgeFetchResult = 'saved' | 'missing' | 'blocked';

// Page titles differ between Cambridge page kinds, so only the HTTP status
// tells a refusal from a page that has no clip.
export function isRefusal(status: number | undefined): boolean {
  return status === 403 || status === 429 || (status ?? 0) >= 500;
}

// `only` skips other headwords: "cooed" opens the "coo" page, whose clip must
// not be stored as "cooed".
export function findUsClip(doc: Document, only?: string): { word: string; src: string } | null {
  for (const header of doc.querySelectorAll('.pos-header')) {
    const word = normalizeWord(header.querySelector('.headword')?.textContent ?? '');
    const src = header.querySelector('.us.dpron-i source[type="audio/mpeg"]')?.getAttribute('src');
    if (src && isWord(word) && (!only || word === normalizeWord(only))) return { word, src };
  }
  return null;
}

export async function saveCambridgeClip(
  rawWord: string,
  base64: string,
  mime: string,
  store: PronStore,
): Promise<boolean> {
  const word = normalizeWord(rawWord);
  if (!isWord(word) || !/^audio\//i.test(mime) || base64.length > MAX_BYTES * 2) return false;
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  if (bytes.length < MIN_BYTES || bytes.length > MAX_BYTES) return false;
  await store.putClip(`cambridge|${word}`, { blob: new Blob([bytes], { type: mime }), createdAt: Date.now() });
  return true;
}
