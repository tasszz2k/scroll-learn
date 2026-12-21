// Ranked IPA text for a word: bundled CMU first, then Open Dictionary, then
// Free Dictionary as a last resort. Wiktionary based sources sometimes return
// fragments ("/ˌɪndəˈ-/" for "individual"), so every candidate is validated.

import type { IpaCandidate, IpaLookupResult, OpenDictResult } from './contracts';
import { lookupCmu } from './cmu';
import { normalizeIpa } from './ipa';
import { defaultLookupDeps, lookupWord } from './lookup';
import { lookupOpenDict } from './opendict';
import { normalizeWord } from './sources';
import { idbStore, type PronStore } from './store';

// Alternation, not a class: the tie bars combine with the previous character.
const SYMBOL_NOISE = /[/[\]()\u02c8\u02cc\u02d0.\s-]|\u0361|\u035c/g;

function stripBrackets(ipa: string): string {
  return ipa.replace(/[/[\]]/g, '').trim();
}

// True for text that cannot be a whole word: hyphen at either end, an
// ellipsis, or (for words of 6+ letters) fewer than 40 percent as many
// symbols as letters.
export function isFragment(ipa: string, word?: string): boolean {
  const text = stripBrackets(ipa);
  if (!text) return true;
  if (/^-|-$|\u2026|\.\.\./.test(text)) return true;
  if (word) {
    const letters = word.replace(/[^a-z]/gi, '').length;
    if (letters >= 6 && text.replace(SYMBOL_NOISE, '').length < letters * 0.4) return true;
  }
  return false;
}

// Full form first, then the form without the optional sound. "(u)" in
// /ˌɪndɪˈvɪd͡ʒ(u)əl/ is a sound some speakers drop.
export function expandOptional(ipa: string): string[] {
  const text = stripBrackets(ipa);
  if (!/\([^)]*\)/.test(text)) return [text];
  const full = text.replace(/[()]/g, '');
  const reduced = text.replace(/\([^)]*\)/g, '');
  return reduced && reduced !== full ? [full, reduced] : [full];
}

function dedupeKey(ipa: string): string {
  return ipa.split('\u02c8').map(normalizeIpa).join('\u02c8');
}

export function rankCandidates(candidates: IpaCandidate[], word?: string): IpaCandidate[] {
  const seen = new Set<string>();
  const out: IpaCandidate[] = [];
  for (const c of candidates) {
    if (isFragment(c.ipa, word)) continue;
    const key = dedupeKey(c.ipa);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(c);
  }
  return out;
}

export interface IpaLookupDeps {
  cmu?: (word: string) => Promise<string[]>;
  openDict?: (word: string) => Promise<OpenDictResult | null>;
  freeDict?: (word: string) => Promise<{ ipa: string | null } | null>;
  store?: PronStore;
  now?: () => number;
}

const US_TAGS = ['US', 'General-American'];

export async function lookupIpa(rawWord: string, deps: IpaLookupDeps = {}): Promise<IpaLookupResult> {
  const empty: IpaLookupResult = { main: null, others: [] };
  const word = normalizeWord(rawWord);
  if (!/^[a-z'-]+$/.test(word)) return empty;

  const store = deps.store ?? idbStore;
  const now = deps.now ?? (() => Date.now());
  const cached = await store.getIpa(word);
  if (cached?.main) return { main: cached.main, others: cached.others };

  const cmuFn = deps.cmu ?? ((w: string) => lookupCmu(w));
  const openFn = deps.openDict ?? ((w: string) => lookupOpenDict(w));
  const freeFn =
    deps.freeDict ?? ((w: string) => lookupWord(w, { ...defaultLookupDeps(), store }));

  let cmuFailed = false;
  const [cmuList, open] = await Promise.all([
    cmuFn(word).catch(() => {
      cmuFailed = true;
      return [] as string[];
    }),
    openFn(word).catch(() => null),
  ]);

  const candidates: IpaCandidate[] = [];
  for (const ipa of cmuList) candidates.push({ ipa: stripBrackets(ipa), source: 'cmu' });
  for (const p of open?.ipa ?? []) {
    if (!p.tags.some((t) => US_TAGS.includes(t))) continue;
    for (const form of expandOptional(p.ipa)) candidates.push({ ipa: form, source: 'opendict' });
  }

  let ranked = rankCandidates(candidates, word);
  if (ranked.length === 0) {
    const free = await freeFn(word).catch(() => null);
    if (free?.ipa) ranked = rankCandidates([{ ipa: stripBrackets(free.ipa), source: 'freedict' }], word);
  }

  const result: IpaLookupResult = { main: ranked[0] ?? null, others: ranked.slice(1) };
  // A failed CMU load would pin a weaker main for good, so skip caching then.
  if (result.main && !cmuFailed) {
    await store.putIpa(word, { ...result, createdAt: now() });
  }
  return result;
}
