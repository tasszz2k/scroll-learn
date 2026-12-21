// Free Dictionary API lookup (IPA text and Wikimedia audio URLs). Only
// successful lookups are cached, so a network blip never sticks.

import { isFragment } from './ipaSources';
import { freeDictionaryUrl, normalizeWord, sortCommonsUrls } from './sources';
import type { CachedLookup, PronStore } from './store';
import { idbStore } from './store';

export interface WordLookup {
  ipa: string | null; // US IPA with slashes removed, or null
  audioUrls: string[];
}

interface ApiPhonetic {
  text?: string;
  audio?: string;
}
interface ApiEntry {
  word?: string;
  phonetic?: string;
  phonetics?: ApiPhonetic[];
}

// Prefer the phonetic that comes with a US recording, then any text. Wiktionary
// fragments such as "/ˌɪndəˈ-/" are never a word's IPA, so they are skipped.
export function parseLookup(entries: unknown): WordLookup {
  const list = Array.isArray(entries) ? (entries as ApiEntry[]) : [];
  const phonetics: ApiPhonetic[] = [];
  for (const e of list) {
    for (const p of e.phonetics ?? []) phonetics.push(p);
    if (e.phonetic) phonetics.push({ text: e.phonetic });
  }
  const audioUrls = sortCommonsUrls(
    phonetics.map((p) => p.audio ?? '').filter((u) => /^https:\/\/.+\.(mp3|ogg|wav)$/i.test(u)),
  );
  const word = list.find((e) => e.word)?.word;
  const usable = (p: ApiPhonetic) => Boolean(p.text) && !isFragment(p.text ?? '', word);
  const us = phonetics.find((p) => usable(p) && /-us\./i.test(p.audio ?? ''));
  const anyText = phonetics.find(usable);
  const text = (us ?? anyText)?.text ?? null;
  const ipa = text ? text.replace(/[/[\]]/g, '').trim() || null : null;
  return { ipa, audioUrls };
}

export interface LookupDeps {
  fetchFn: typeof fetch;
  store: PronStore;
  now: () => number;
}

export function defaultLookupDeps(): LookupDeps {
  return { fetchFn: (...a) => fetch(...a), store: idbStore, now: () => Date.now() };
}

export async function lookupWord(
  rawWord: string,
  deps: LookupDeps = defaultLookupDeps(),
): Promise<WordLookup | null> {
  const word = normalizeWord(rawWord);
  const url = freeDictionaryUrl(word);
  if (!url) return null;
  const cached = await deps.store.getLookup(word);
  // Older cache entries may hold a fragment saved before the check existed.
  if (cached) {
    const ipa = cached.ipa && isFragment(cached.ipa, word) ? null : cached.ipa;
    return { ipa, audioUrls: cached.audioUrls };
  }
  try {
    const res = await deps.fetchFn(url);
    if (!res.ok) return null;
    const parsed = parseLookup(await res.json());
    if (parsed.ipa || parsed.audioUrls.length > 0) {
      const entry: CachedLookup = { ...parsed, createdAt: deps.now() };
      await deps.store.putLookup(word, entry);
    }
    return parsed;
  } catch {
    return null;
  }
}
