// Open Dictionary API client (Wiktionary data with accent-tagged IPA and
// Wikimedia Commons audio, each clip with author and license). No key, CORS
// open, 100 requests per 10 s per IP. Verified live on 2026-12-21:
//   GET https://api.opendictionary.dev/api/v3/entries/en/<word>
//   200 { word, entries: [{ pronunciations: [{ ipa?, enpr?, accents[], tags[] }],
//                           audio: [{ file, mp3Url, oggUrl, accents[], tags[],
//                                     sourceUrl, license: { name, url }, author }] }] }
//   404 (HTML body) for an unknown word.

import type { AudioCredit, OpenDictAudio, OpenDictIpa, OpenDictResult } from './contracts';
import { normalizeWord } from './sources';

const BASE_URL = 'https://api.opendictionary.dev/api/v3/entries/en/';

// Real limit is 100 per 10 s. Stay under it so a burst never earns a 429.
const WINDOW_MS = 10_000;
const MAX_PER_WINDOW = 90;

interface RawPron {
  ipa?: unknown;
  accents?: unknown;
  tags?: unknown;
}
interface RawAudio {
  mp3Url?: unknown;
  oggUrl?: unknown;
  accents?: unknown;
  tags?: unknown;
  sourceUrl?: unknown;
  license?: { name?: unknown } | null;
  author?: unknown;
}

function strings(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

// Slashes are dropped; narrow phonetic transcriptions in [] are not a
// word's phonemic form, so they are skipped.
function cleanIpa(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  if (!t || t.startsWith('[')) return null;
  return t.replace(/\//g, '').trim() || null;
}

export function parseOpenDict(json: unknown): OpenDictResult {
  const result: OpenDictResult = { ipa: [], audio: [] };
  const entries = (json as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(entries)) return result;

  const seenIpa = new Set<string>();
  const seenAudio = new Set<string>();
  for (const entry of entries as { pronunciations?: unknown; audio?: unknown }[]) {
    for (const p of Array.isArray(entry?.pronunciations) ? (entry.pronunciations as RawPron[]) : []) {
      const ipa = cleanIpa(p?.ipa);
      if (!ipa) continue;
      const tags = [...new Set([...strings(p.accents), ...strings(p.tags)])];
      const key = `${ipa}|${tags.join(',')}`;
      if (seenIpa.has(key)) continue;
      seenIpa.add(key);
      const item: OpenDictIpa = { ipa, tags };
      result.ipa.push(item);
    }
    for (const a of Array.isArray(entry?.audio) ? (entry.audio as RawAudio[]) : []) {
      const url = str(a?.mp3Url) ?? str(a?.oggUrl);
      if (!url || seenAudio.has(url)) continue;
      seenAudio.add(url);
      const credit: AudioCredit = {};
      const author = str(a.author);
      const license = str(a.license?.name);
      const page = str(a.sourceUrl);
      if (author) credit.author = author;
      if (license) credit.license = license;
      if (page) credit.url = page;
      const item: OpenDictAudio = { url, accent: strings(a.accents)[0] ?? strings(a.tags)[0] ?? null, credit };
      result.audio.push(item);
    }
  }
  return result;
}

const cache = new Map<string, OpenDictResult | null>();
let recent: number[] = [];

export function resetOpenDictState(): void {
  cache.clear();
  recent = [];
}

async function acquireSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    recent = recent.filter((t) => now - t < WINDOW_MS);
    if (recent.length < MAX_PER_WINDOW) {
      recent.push(now);
      return;
    }
    await new Promise((r) => setTimeout(r, recent[0] + WINDOW_MS - now + 5));
  }
}

// Null on a network error, an HTTP error or an unknown word. Unknown words
// (404) are remembered for the session; network failures are not.
export async function lookupOpenDict(
  rawWord: string,
  deps: { fetchFn: typeof fetch } = { fetchFn: (...a) => fetch(...a) },
): Promise<OpenDictResult | null> {
  const word = normalizeWord(rawWord);
  if (!/^[a-z'-]+$/.test(word)) return null;
  if (cache.has(word)) return cache.get(word) ?? null;
  try {
    await acquireSlot();
    const res = await deps.fetchFn(BASE_URL + encodeURIComponent(word));
    if (res.status === 404) {
      cache.set(word, null);
      return null;
    }
    if (!res.ok) return null;
    const parsed = parseOpenDict(await res.json());
    cache.set(word, parsed);
    return parsed;
  } catch {
    return null;
  }
}
