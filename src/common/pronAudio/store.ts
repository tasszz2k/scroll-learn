// Local cache for resolved word audio, dictionary lookups and failed fetches.
// IndexedDB in the browser; an in-memory twin for tests and for contexts
// without IndexedDB (the cache is then simply skipped).

import type { IpaCandidate } from './contracts';

export interface CachedClip {
  blob: Blob;
  createdAt: number;
}

export interface CachedLookup {
  ipa: string | null;
  audioUrls: string[];
  createdAt: number;
}

export interface CachedIpa {
  main: IpaCandidate | null;
  others: IpaCandidate[];
  createdAt: number;
}

export interface PronStore {
  getClip(key: string): Promise<CachedClip | null>;
  putClip(key: string, clip: CachedClip): Promise<void>;
  getNegative(key: string): Promise<number | null>; // expiry ms
  putNegative(key: string, expiresAt: number): Promise<void>;
  getLookup(word: string): Promise<CachedLookup | null>;
  putLookup(word: string, lookup: CachedLookup): Promise<void>;
  getIpa(word: string): Promise<CachedIpa | null>;
  putIpa(word: string, value: CachedIpa): Promise<void>;
}

export function createMemoryStore(): PronStore {
  const clips = new Map<string, CachedClip>();
  const neg = new Map<string, number>();
  const lookups = new Map<string, CachedLookup>();
  const ipas = new Map<string, CachedIpa>();
  return {
    async getClip(k) { return clips.get(k) ?? null; },
    async putClip(k, v) { clips.set(k, v); },
    async getNegative(k) { return neg.get(k) ?? null; },
    async putNegative(k, v) { neg.set(k, v); },
    async getLookup(k) { return lookups.get(k) ?? null; },
    async putLookup(k, v) { lookups.set(k, v); },
    async getIpa(k) { return ipas.get(k) ?? null; },
    async putIpa(k, v) { ipas.set(k, v); },
  };
}

const DB_NAME = 'scrolllearn-pron-audio';
const DB_VERSION = 1;
const CLIPS = 'clips';
const NEG = 'negative';
const LOOKUPS = 'lookups';
const IPA_PREFIX = 'ipa|';
// Clips are about 15 KB each, so this stays near 45 MB at most.
const MAX_CLIPS = 3000;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CLIPS)) db.createObjectStore(CLIPS);
      if (!db.objectStoreNames.contains(NEG)) db.createObjectStore(NEG);
      if (!db.objectStoreNames.contains(LOOKUPS)) db.createObjectStore(LOOKUPS);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('IndexedDB open failed'));
    };
  });
  return dbPromise;
}

function request<T>(storeName: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb()
    .then(
      (db) =>
        new Promise<T | null>((resolve) => {
          try {
            const tx = db.transaction(storeName, mode);
            const req = run(tx.objectStore(storeName));
            req.onsuccess = () => resolve((req.result as T) ?? null);
            req.onerror = () => resolve(null);
          } catch {
            resolve(null);
          }
        }),
    )
    .catch(() => null);
}

async function trimClips(): Promise<void> {
  const count = await request<number>(CLIPS, 'readonly', (s) => s.count());
  if (count === null || count <= MAX_CLIPS) return;
  const db = await openDb().catch(() => null);
  if (!db) return;
  // Drop the oldest 10 percent in insertion-key order. Exact LRU is not worth
  // the extra index for tiny files.
  const drop = Math.ceil(MAX_CLIPS / 10);
  await new Promise<void>((resolve) => {
    let removed = 0;
    const tx = db.transaction(CLIPS, 'readwrite');
    const cursorReq = tx.objectStore(CLIPS).openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor || removed >= drop) return;
      // Cambridge clips cannot be fetched again without another page visit,
      // and they sort first, so they would be the first to go.
      if (!String(cursor.key).startsWith('cambridge|')) {
        cursor.delete();
        removed++;
      }
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

export const idbStore: PronStore = {
  async getClip(key) {
    return (await request<CachedClip>(CLIPS, 'readonly', (s) => s.get(key))) ?? null;
  },
  async putClip(key, clip) {
    await request(CLIPS, 'readwrite', (s) => s.put(clip, key));
    void trimClips();
  },
  async getNegative(key) {
    return (await request<number>(NEG, 'readonly', (s) => s.get(key))) ?? null;
  },
  async putNegative(key, expiresAt) {
    await request(NEG, 'readwrite', (s) => s.put(expiresAt, key));
  },
  async getLookup(word) {
    return (await request<CachedLookup>(LOOKUPS, 'readonly', (s) => s.get(word))) ?? null;
  },
  async putLookup(word, lookup) {
    await request(LOOKUPS, 'readwrite', (s) => s.put(lookup, word));
  },
  // Shares the lookups store under a key prefix, so no DB version bump. Word
  // keys never contain a pipe, so the two kinds cannot collide.
  async getIpa(word) {
    return (await request<CachedIpa>(LOOKUPS, 'readonly', (s) => s.get(IPA_PREFIX + word))) ?? null;
  },
  async putIpa(word, value) {
    await request(LOOKUPS, 'readwrite', (s) => s.put(value, IPA_PREFIX + word));
  },
};

// Keys are `source|word`, so counting them needs no audio to be read.
export async function listClipKeys(): Promise<string[]> {
  const keys = await request<IDBValidKey[]>(CLIPS, 'readonly', (s) => s.getAllKeys());
  return (keys ?? []).map(String);
}
