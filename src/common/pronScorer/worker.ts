// Owns the single on-device scorer. It lives in a worker so the WASM model
// (about 300 MB while scoring) never blocks or bloats the dashboard page.

import { createScorer, type Scorer } from 'pronunciada';
import wasmUrl from 'pronunciada/pronunciada-module.wasm?url';
import { makeCanaryAudio, validateCanaryResult } from './canary';
import { SCORER_CACHE_NAME } from './files';
import type { WorkerReply, WorkerRequest } from './protocol';

const ctx = self as unknown as {
  postMessage(message: WorkerReply): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

interface Urls {
  modelUrl: string;
  bundleUrl: string;
}

// onnxruntime writes harmless warnings to stderr, and Chrome lists each one as an
// extension error. The WASM module binds console.error when it is created, so
// this must run before the first scorer.
const consoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  if (String(args[0]).includes('[W:onnxruntime:')) console.debug(...args);
  else consoleError(...args);
};

let scorer: Scorer | null = null;
let scorerKey = '';
let loading: Promise<Scorer> | null = null;
let loadingKey = '';

const keyOf = (urls: Urls) => `${urls.modelUrl}|${urls.bundleUrl}`;

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Old model revisions are about 65 MB each, so drop anything that is not the
// active pair before the package downloads or reads its files.
async function pruneStaleCache(urls: Urls): Promise<void> {
  try {
    if (!(await caches.has(SCORER_CACHE_NAME))) return;
    const cache = await caches.open(SCORER_CACHE_NAME);
    const keep = new Set([urls.modelUrl, urls.bundleUrl]);
    for (const req of await cache.keys()) {
      if (!keep.has(req.url)) await cache.delete(req);
    }
  } catch {
    // Cache Storage can be unavailable; the scorer still works without it.
  }
}

function create(urls: Urls, reqId: number): Promise<Scorer> {
  const progress = new Map<string, { loaded: number; total: number }>();
  return createScorer({
    lang: 'en',
    model: urls.modelUrl,
    bundle: urls.bundleUrl,
    threads: 1,
    locateFile: name => (name.endsWith('.wasm') ? wasmUrl : name),
    onProgress: ({ url, loaded, total }) => {
      progress.set(url, { loaded, total });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const p of progress.values()) {
        sumLoaded += p.loaded;
        sumTotal += p.total;
      }
      ctx.postMessage({ type: 'progress', reqId, loaded: sumLoaded, total: sumTotal });
    },
  });
}

function load(reqId: number, urls: Urls): Promise<Scorer> {
  const key = keyOf(urls);
  if (scorer && scorerKey === key) return Promise.resolve(scorer);
  if (loading && loadingKey === key) return loading;
  // The client resets the worker before it changes models, so a different key
  // here means a stale scorer. Free it rather than keep two in memory.
  scorer?.free();
  scorer = null;
  loadingKey = key;
  const promise = pruneStaleCache(urls)
    .then(() => create(urls, reqId))
    .then(
      s => {
        scorer = s;
        scorerKey = key;
        if (loading === promise) loading = null;
        return s;
      },
      err => {
        if (loading === promise) loading = null;
        throw err;
      },
    );
  loading = promise;
  return promise;
}

async function trial(reqId: number, urls: Urls, target: object, expectedWords: number): Promise<string | null> {
  const candidate = await create(urls, reqId);
  try {
    const result = candidate.score(makeCanaryAudio(), target);
    return validateCanaryResult(result, expectedWords);
  } catch (err) {
    return `The model could not score the test audio: ${message(err)}`;
  } finally {
    candidate.free();
  }
}

ctx.onmessage = event => {
  const msg = event.data;
  if (msg.type === 'load') {
    load(msg.reqId, msg).then(
      () => ctx.postMessage({ type: 'loaded', reqId: msg.reqId }),
      err => ctx.postMessage({ type: 'error', reqId: msg.reqId, code: 'load-failed', message: message(err) }),
    );
  } else if (msg.type === 'trial') {
    trial(msg.reqId, msg, msg.target, msg.expectedWords).then(
      problem => ctx.postMessage({ type: 'trialed', reqId: msg.reqId, problem }),
      err => ctx.postMessage({ type: 'error', reqId: msg.reqId, code: 'load-failed', message: message(err) }),
    );
  } else if (msg.type === 'score') {
    if (!scorer) {
      ctx.postMessage({ type: 'error', reqId: msg.reqId, code: 'not-ready', message: 'Scorer is not loaded' });
      return;
    }
    try {
      const results = msg.targets.map(target => scorer!.score(msg.samples, target));
      ctx.postMessage({ type: 'scored', reqId: msg.reqId, results });
    } catch (err) {
      ctx.postMessage({ type: 'error', reqId: msg.reqId, code: 'score-failed', message: message(err) });
    }
  } else if (msg.type === 'free') {
    scorer?.free();
    scorer = null;
    scorerKey = '';
  }
};
