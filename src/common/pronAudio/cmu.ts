// US IPA from the bundled CMU Pronouncing Dictionary (public/ipa/cmu-us.json,
// built by scripts/build-cmu-ipa.mjs). Dashboard pages only: content scripts
// must never import this file, they cannot fetch extension URLs.

import { normalizeWord } from './sources';

export type CmuMap = Record<string, string | string[]>;

export interface CmuDeps {
  load?: () => Promise<CmuMap>;
}

let mapPromise: Promise<CmuMap> | null = null;

async function loadBundled(): Promise<CmuMap> {
  const res = await fetch(chrome.runtime.getURL('ipa/cmu-us.json'));
  if (!res.ok) throw new Error(`cmu-us.json: HTTP ${res.status}`);
  return (await res.json()) as CmuMap;
}

function defaultLoad(): Promise<CmuMap> {
  if (!mapPromise) {
    // A failed load must not stick, or the word checker stays broken until reload.
    mapPromise = loadBundled().catch((err) => {
      mapPromise = null;
      throw err;
    });
  }
  return mapPromise;
}

// IPA without slashes, main pronunciation first. Empty when the word is unknown.
export async function lookupCmu(word: string, deps: CmuDeps = {}): Promise<string[]> {
  const key = normalizeWord(word);
  if (!key) return [];
  const map = await (deps.load ?? defaultLoad)();
  if (!Object.prototype.hasOwnProperty.call(map, key)) return [];
  const hit = map[key];
  return Array.isArray(hit) ? [...hit] : [hit];
}
