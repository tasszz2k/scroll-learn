// Resolve a word to a human recording. Tries sources in order, caches every
// success, and remembers failures for a week so a 404 is not retried on every
// click. Returns null when nothing works: the caller falls back to TTS.

import {
  getPronAudioCredits,
  getSettings,
  savePronAudioCredits,
} from '../storage';
import type { PronAudioCredits } from '../types';
import type { AudioCredit, OpenDictResult } from './contracts';
import { mwLookup, MwUnavailableError } from './mw';
import { lookupOpenDict } from './opendict';
import {
  DEFAULT_SOURCE_ORDER,
  googleUrl,
  mwAudioUrl,
  normalizeWord,
  oxfordUrl,
  type AudioSourceId,
} from './sources';
import { idbStore, type PronStore } from './store';

export const NEGATIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_CLIP_BYTES = 1000;
const MAX_CREDITS = 3000;

export interface ResolvedAudio {
  blob: Blob;
  source: AudioSourceId;
  credit?: AudioCredit;
}

export interface ResolveDeps {
  fetchFn: typeof fetch;
  store: PronStore;
  now: () => number;
  getMwKey: () => Promise<string>;
  // Source ids in play order. Omitted: the default order.
  getOrder?: () => Promise<string[]>;
  mw: (word: string, key: string) => Promise<string | null>;
  openDict: (word: string) => Promise<OpenDictResult | null>;
  // Credits live outside PronStore (device-local storage), so a cached clip
  // keeps its attribution. Both are optional: without them no credit is kept.
  getCredit?: (key: string) => Promise<AudioCredit | null>;
  putCredit?: (key: string, credit: AudioCredit) => Promise<void>;
}

let creditQueue: Promise<unknown> = Promise.resolve();

export function defaultResolveDeps(): ResolveDeps {
  return {
    fetchFn: (...a) => fetch(...a),
    store: idbStore,
    now: () => Date.now(),
    getOrder: () => getSettings().then((s) => s.pronSourceOrder).catch(() => DEFAULT_SOURCE_ORDER),
    getMwKey: () => getSettings().then((s) => s.mwLearnersApiKey ?? '').catch(() => ''),
    mw: (w, key) => mwLookup(w, key),
    openDict: (w) => lookupOpenDict(w),
    getCredit: async (key) => (await getPronAudioCredits().catch(() => ({} as PronAudioCredits)))[key] ?? null,
    putCredit: (key, credit) => {
      const run = async () => {
        const all = await getPronAudioCredits().catch(() => ({} as PronAudioCredits));
        delete all[key];
        const entries = Object.entries({ ...all, [key]: credit });
        await savePronAudioCredits(Object.fromEntries(entries.slice(-MAX_CREDITS)));
      };
      const next = creditQueue.then(run, run);
      creditQueue = next.catch(() => undefined);
      return next.catch(() => undefined);
    },
  };
}

interface Candidate {
  url: string;
  credit?: AudioCredit;
}

interface Step {
  source: AudioSourceId;
  // Lazy so a lookup only happens when earlier sources failed. A throw of
  // MwUnavailableError skips the step without a negative cache entry.
  candidates: () => Promise<Candidate[]>;
}

// Commons file names like "En-us-the_ship.ogg" are phrases, not the word.
const ARTICLE_PREFIX = /(^|[-\s])(a|an|the|to)_/i;

export function isUsableOpenDictClip(url: string, accent: string | null): boolean {
  if (!accent || !/\bUS\b|american/i.test(accent)) return false;
  const last = url.split('/').pop() ?? '';
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // Keep the raw name when the escape is malformed.
  }
  return !ARTICLE_PREFIX.test(name);
}

async function mwStep(word: string, deps: ResolveDeps): Promise<Step | null> {
  const key = (await deps.getMwKey().catch(() => '')).trim();
  if (!key) return null;
  return {
    source: 'mw',
    candidates: async () => {
      const file = await deps.mw(word, key);
      return file ? [{ url: mwAudioUrl(file) }] : [];
    },
  };
}

async function buildSteps(word: string, deps: ResolveDeps): Promise<Step[]> {
  const one = (u: string | null) => async (): Promise<Candidate[]> => (u ? [{ url: u }] : []);
  // Cache only: see cambridge.ts.
  const steps: Step[] = [{ source: 'cambridge', candidates: async () => [] }];
  const mw = await mwStep(word, deps);
  if (mw) steps.push(mw);
  steps.push(
    { source: 'oxford', candidates: one(oxfordUrl(word)) },
    { source: 'google-us', candidates: one(googleUrl(word)) },
    {
      source: 'opendict',
      candidates: async () => {
        const res = await deps.openDict(word);
        return (res?.audio ?? [])
          .filter((a) => isUsableOpenDictClip(a.url, a.accent))
          .slice(0, 2)
          .map((a) => ({ url: a.url, credit: a.credit }));
      },
    },
  );
  return steps;
}

// Keeps only the sources in `order`, in that order.
export function applySourceOrder<T extends { source: string }>(steps: T[], order: string[]): T[] {
  const out: T[] = [];
  for (const id of order) {
    const step = steps.find((s) => s.source === id);
    if (step && !out.includes(step)) out.push(step);
  }
  return out;
}

// The learner's order, starting with the source that follows `id`.
export function startAfter(order: string[], id: string): string[] {
  const i = order.indexOf(id);
  return i < 0 ? order : [...order.slice(i + 1), ...order.slice(0, i)];
}

async function fetchClip(url: string, deps: ResolveDeps): Promise<Blob | null> {
  try {
    const res = await deps.fetchFn(url);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') ?? '';
    if (!/^audio\//i.test(type) && !/\.(mp3|ogg|wav)$/i.test(url)) return null;
    const blob = await res.blob();
    return blob.size >= MIN_CLIP_BYTES ? blob : null;
  } catch {
    return null;
  }
}

export async function resolveWordAudio(
  rawWord: string,
  deps: ResolveDeps = defaultResolveDeps(),
  // A forced source is a deliberate pick, so it ignores the failure memory.
  only?: AudioSourceId,
  // Fallback when that source had nothing: continue with the next one.
  after?: AudioSourceId,
): Promise<ResolvedAudio | null> {
  const word = normalizeWord(rawWord);
  if (!word) return null;

  const all = await buildSteps(word, deps);
  const order = only ? null : await (deps.getOrder?.() ?? Promise.resolve(DEFAULT_SOURCE_ORDER)).catch(() => DEFAULT_SOURCE_ORDER);
  const steps = order ? applySourceOrder(all, after ? startAfter(order, after) : order) : all;
  for (const step of steps) {
    if (only && step.source !== only) continue;
    const cacheKey = `${step.source}|${word}`;

    const cached = await deps.store.getClip(cacheKey);
    if (cached) {
      const credit = step.source === 'opendict' ? await deps.getCredit?.(cacheKey).catch(() => null) : null;
      return { blob: cached.blob, source: step.source, ...(credit ? { credit } : {}) };
    }

    // A miss is not a failure: the clip appears as soon as the page is visited.
    if (step.source === 'cambridge') continue;

    const negUntil = await deps.store.getNegative(cacheKey);
    if (!only && negUntil !== null && negUntil > deps.now()) continue;

    let candidates: Candidate[] = [];
    try {
      candidates = await step.candidates();
    } catch (err) {
      if (err instanceof MwUnavailableError) continue;
      candidates = [];
    }
    for (const c of candidates) {
      const found = await fetchClip(c.url, deps);
      if (!found) continue;
      await deps.store.putClip(cacheKey, { blob: found, createdAt: deps.now() });
      if (c.credit) await deps.putCredit?.(cacheKey, c.credit);
      return { blob: found, source: step.source, ...(c.credit ? { credit: c.credit } : {}) };
    }
    await deps.store.putNegative(cacheKey, deps.now() + NEGATIVE_TTL_MS);
  }
  return null;
}
