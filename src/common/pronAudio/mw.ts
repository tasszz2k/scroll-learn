// Merriam-Webster Learner's Dictionary lookup. It returns the audio file name
// of the first US pronunciation; sources.ts turns that into a media URL.
// The free tier allows 1,000 calls a day, so a local counter stops at 900.

import { getMwUsage, saveMwUsage } from '../storage';
import type { MwUsage } from '../types';
import { normalizeWord } from './sources';

export const MW_DAILY_LIMIT = 900;

// Thrown when no answer was obtained (cap reached, network error, bad key).
// The caller must not cache this as "word has no audio".
export class MwUnavailableError extends Error {
  reason: 'limit' | 'error';
  constructor(reason: 'limit' | 'error') {
    super(`Merriam-Webster unavailable: ${reason}`);
    this.reason = reason;
  }
}

export interface MwDeps {
  fetchFn: typeof fetch;
  getUsage: () => Promise<MwUsage | null>;
  saveUsage: (usage: MwUsage) => Promise<void>;
  today: () => string;
}

export function localDateKey(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function defaultMwDeps(): MwDeps {
  return {
    fetchFn: (...a) => fetch(...a),
    getUsage: () => getMwUsage().catch(() => null),
    saveUsage: saveMwUsage,
    today: () => localDateKey(),
  };
}

// Calls can overlap (two words resolving at once), so the read-modify-write
// of the counter is chained.
let counterQueue: Promise<unknown> = Promise.resolve();

function reserveCall(deps: MwDeps): Promise<boolean> {
  const run = async (): Promise<boolean> => {
    const today = deps.today();
    const usage = await deps.getUsage();
    const count = usage && usage.date === today ? usage.count : 0;
    if (count >= MW_DAILY_LIMIT) return false;
    await deps.saveUsage({ date: today, count: count + 1 });
    return true;
  };
  const next = counterQueue.then(run, run);
  counterQueue = next.catch(() => undefined);
  return next;
}

interface MwEntry {
  meta?: { id?: string; stems?: string[] };
  hwi?: { hw?: string; prs?: Array<{ sound?: { audio?: string } }> };
}

function firstAudio(entry: MwEntry): string | null {
  for (const pr of entry.hwi?.prs ?? []) {
    const file = pr.sound?.audio;
    if (typeof file === 'string' && /^[A-Za-z0-9_-]+$/.test(file)) return file;
  }
  return null;
}

// Exact headword first. Inflected forms ("ships") match through meta.stems.
// An unrelated entry the API returned as a loose match is never used.
export function pickMwAudio(json: unknown, word: string): string | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  if (typeof json[0] === 'string') return null; // spelling suggestions
  const entries = json.filter((e): e is MwEntry => typeof e === 'object' && e !== null);
  const headword = (e: MwEntry) => (e.hwi?.hw ?? '').replace(/\*/g, '').toLowerCase();
  for (const e of entries) {
    if (headword(e) === word) {
      const file = firstAudio(e);
      if (file) return file;
    }
  }
  for (const e of entries) {
    if ((e.meta?.stems ?? []).some((s) => s.toLowerCase() === word)) {
      const file = firstAudio(e);
      if (file) return file;
    }
  }
  return null;
}

export async function mwLookup(
  rawWord: string,
  key: string,
  deps: MwDeps = defaultMwDeps(),
): Promise<string | null> {
  const word = normalizeWord(rawWord);
  if (!word || !key.trim()) return null;
  if (!(await reserveCall(deps))) throw new MwUnavailableError('limit');

  const url =
    `https://www.dictionaryapi.com/api/v3/references/learners/json/` +
    `${encodeURIComponent(word)}?key=${encodeURIComponent(key.trim())}`;
  let res: Response;
  try {
    res = await deps.fetchFn(url);
  } catch {
    throw new MwUnavailableError('error');
  }
  if (!res.ok) throw new MwUnavailableError('error');
  let json: unknown;
  try {
    // A rejected key answers with plain text, not JSON.
    json = await res.json();
  } catch {
    throw new MwUnavailableError('error');
  }
  return pickMwAudio(json, word);
}
