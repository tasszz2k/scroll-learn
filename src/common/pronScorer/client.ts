// Main-thread API for the on-device scorer. Only dashboard pages and the side
// panel may import this (never a content script).

import { getPronScorerRevision, savePronScorerRevision } from '../storage';
import { SCORER_CACHE_NAME, scorerUrls, type ScorerUrls } from './files';
import { MODEL_REVISION, PRONUNCIADA_VERSION } from './pinned';
import type { WorkerReply, WorkerRequest } from './protocol';
import { getSentenceTarget, getWordTargets } from './targets';
import { engineCompatible, fetchLatestEngineVersion, fetchLatestRevision, isNewerVersion } from './updates';
import {
  buildLocalGrade,
  buildSentenceGrade,
  type LocalSentenceResult,
  type LocalWordResult,
  type SentenceScoreLike,
} from './verdict';

export type { LocalSentenceResult, LocalWordResult } from './verdict';

export type LocalScoreErrorCode =
  | 'unsupported'
  | 'not-ready'
  | 'no-target'
  | 'load-failed'
  | 'decode-failed'
  | 'score-failed';

export class LocalScoreError extends Error {
  code: LocalScoreErrorCode;
  constructor(code: LocalScoreErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'LocalScoreError';
    this.code = code;
  }
}

export interface LocalScorerStatus {
  downloaded: boolean;
  sizeMb: number;
  // Model revision in use and whether it is the one bundled with this build.
  revision: string;
  bundledRevision: boolean;
  engineVersion: string;
}

export type ScorerUpdateOutcome =
  | { state: 'up-to-date'; revision: string; engineLatest: string | null; engineNewer: string | null }
  | { state: 'updated'; revision: string; previous: string }
  // The model host moved on, but its engine no longer matches the one inside
  // this extension, so only a new extension release can use it.
  | { state: 'engine-update-needed'; engineLatest: string };

const SIZE_MB = 65;
const LOAD_TIMEOUT_MS = 180_000;
const SCORE_TIMEOUT_MS = 20_000;
const SENTENCE_SCORE_TIMEOUT_MS = 40_000;
const IDLE_MS = 60_000;

interface Pending {
  resolve: (reply: WorkerReply) => void;
  reject: (err: LocalScoreError) => void;
  timer: ReturnType<typeof setTimeout>;
}

let worker: Worker | null = null;
let loaded = false;
let loadPromise: Promise<void> | null = null;
let activeUrls: ScorerUrls | null = null;
let nextReqId = 1;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
const pending = new Map<number, Pending>();
const progressListeners = new Set<(p: { loaded: number; total: number }) => void>();

export function isLocalScorerSupported(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof caches !== 'undefined'
  );
}

function clearIdle(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = null;
}

function stopWorker(reason?: LocalScoreError): void {
  clearIdle();
  if (worker) {
    worker.terminate();
    worker = null;
  }
  loaded = false;
  loadPromise = null;
  for (const [id, p] of pending) {
    clearTimeout(p.timer);
    pending.delete(id);
    if (reason) p.reject(reason);
  }
}

// Frees the roughly 300 MB the model holds once the learner stops practicing.
function scheduleIdle(): void {
  clearIdle();
  idleTimer = setTimeout(() => {
    if (pending.size === 0) stopWorker();
  }, IDLE_MS);
}

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (event: MessageEvent<WorkerReply>) => {
    const reply = event.data;
    if (reply.type === 'progress') {
      for (const listener of progressListeners) listener({ loaded: reply.loaded, total: reply.total });
      return;
    }
    const p = pending.get(reply.reqId);
    if (!p) return;
    clearTimeout(p.timer);
    pending.delete(reply.reqId);
    if (reply.type === 'error') p.reject(new LocalScoreError(reply.code, reply.message));
    else p.resolve(reply);
  };
  w.onerror = event => {
    event.preventDefault();
    stopWorker(new LocalScoreError('load-failed', event.message || 'Worker failed'));
  };
  worker = w;
  return w;
}

function request(
  build: (reqId: number) => WorkerRequest,
  timeoutMs: number,
  timeoutCode: LocalScoreErrorCode,
  transfer: Transferable[] = [],
): Promise<WorkerReply> {
  return new Promise<WorkerReply>((resolve, reject) => {
    let w: Worker;
    try {
      w = getWorker();
    } catch (err) {
      reject(new LocalScoreError('load-failed', err instanceof Error ? err.message : String(err)));
      return;
    }
    clearIdle();
    const reqId = nextReqId++;
    const timer = setTimeout(() => {
      pending.delete(reqId);
      reject(new LocalScoreError(timeoutCode, 'Timed out'));
      // A stuck worker cannot be trusted with the next request.
      stopWorker(new LocalScoreError(timeoutCode, 'Worker was reset'));
    }, timeoutMs);
    pending.set(reqId, { resolve, reject, timer });
    try {
      w.postMessage(build(reqId), transfer);
    } catch (err) {
      clearTimeout(timer);
      pending.delete(reqId);
      reject(new LocalScoreError(timeoutCode, err instanceof Error ? err.message : String(err)));
    }
  }).finally(() => {
    if (worker && pending.size === 0) scheduleIdle();
  });
}

// The revision the learner updated to, else the one bundled with the build.
async function getActiveUrls(): Promise<ScorerUrls> {
  if (!activeUrls) {
    let revision: string | null = null;
    try {
      revision = await getPronScorerRevision();
    } catch {
      // Storage unreadable: the bundled revision is always safe.
    }
    activeUrls = scorerUrls(revision ?? MODEL_REVISION);
  }
  return activeUrls;
}

function ensureLoaded(): Promise<void> {
  if (loaded) return Promise.resolve();
  if (!isLocalScorerSupported()) return Promise.reject(new LocalScoreError('unsupported'));
  if (!loadPromise) {
    loadPromise = getActiveUrls()
      .then(urls =>
        request(
          reqId => ({ type: 'load', reqId, modelUrl: urls.modelUrl, bundleUrl: urls.bundleUrl }),
          LOAD_TIMEOUT_MS,
          'load-failed',
        ),
      )
      .then(
      () => {
        loaded = true;
      },
      err => {
        loadPromise = null;
        throw err instanceof LocalScoreError ? err : new LocalScoreError('load-failed');
      },
    );
  }
  return loadPromise;
}

export async function getLocalScorerStatus(): Promise<LocalScorerStatus> {
  const active = await getActiveUrls();
  const none: LocalScorerStatus = {
    downloaded: false,
    sizeMb: SIZE_MB,
    revision: active.revision,
    bundledRevision: active.revision === MODEL_REVISION,
    engineVersion: PRONUNCIADA_VERSION,
  };
  if (typeof caches === 'undefined') return none;
  try {
    if (!(await caches.has(SCORER_CACHE_NAME))) return none;
    const cache = await caches.open(SCORER_CACHE_NAME);
    const urls = new Set((await cache.keys()).map(r => r.url));
    return { ...none, downloaded: urls.has(active.modelUrl) && urls.has(active.bundleUrl) };
  } catch {
    return none;
  }
}

async function pruneCacheExcept(keep: ScorerUrls): Promise<void> {
  try {
    if (typeof caches === 'undefined' || !(await caches.has(SCORER_CACHE_NAME))) return;
    const cache = await caches.open(SCORER_CACHE_NAME);
    for (const req of await cache.keys()) {
      if (req.url !== keep.modelUrl && req.url !== keep.bundleUrl) await cache.delete(req);
    }
  } catch {
    // Leftover files are removed on the next scorer load.
  }
}

// The one "check and update" action. It only ever switches to a model that
// downloaded fully and passed a trial run, so a bad upload upstream leaves the
// working model in place.
export async function checkAndUpdateLocalScorer(
  onProgress?: (p: { loaded: number; total: number }) => void,
): Promise<ScorerUpdateOutcome> {
  if (!isLocalScorerSupported()) throw new LocalScoreError('unsupported');

  let latest: string;
  try {
    latest = await fetchLatestRevision();
  } catch (err) {
    throw new LocalScoreError('load-failed', err instanceof Error ? err.message : undefined);
  }
  const engineLatest = await fetchLatestEngineVersion();
  const current = await getActiveUrls();

  if (latest === current.revision) {
    const engineNewer = engineLatest && isNewerVersion(PRONUNCIADA_VERSION, engineLatest) ? engineLatest : null;
    return { state: 'up-to-date', revision: latest, engineLatest, engineNewer };
  }
  if (engineLatest && !engineCompatible(PRONUNCIADA_VERSION, engineLatest)) {
    return { state: 'engine-update-needed', engineLatest };
  }

  // A fixed, curated word gives the trial a target the engine must accept.
  let entry = null;
  try {
    entry = await getWordTargets('ship');
  } catch {
    // handled below
  }
  const words = (entry?.carrier as { words?: unknown[] } | undefined)?.words;
  if (!entry || !Array.isArray(words)) {
    throw new LocalScoreError('no-target', 'Pronunciation targets are not available for the test run');
  }

  const next = scorerUrls(latest);
  // The trial needs the memory the running model holds.
  stopWorker(new LocalScoreError('not-ready', 'The scorer was reset for an update'));
  if (onProgress) progressListeners.add(onProgress);
  try {
    const reply = await request(
      reqId => ({
        type: 'trial',
        reqId,
        modelUrl: next.modelUrl,
        bundleUrl: next.bundleUrl,
        target: entry.carrier,
        expectedWords: words.length,
      }),
      LOAD_TIMEOUT_MS,
      'load-failed',
    );
    if (reply.type !== 'trialed') throw new LocalScoreError('load-failed');
    if (reply.problem) throw new LocalScoreError('load-failed', reply.problem);
  } catch (err) {
    await pruneCacheExcept(current);
    throw err instanceof LocalScoreError ? err : new LocalScoreError('load-failed');
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
    stopWorker();
  }

  await savePronScorerRevision(latest === MODEL_REVISION ? null : latest);
  activeUrls = next;
  await pruneCacheExcept(next);
  return { state: 'updated', revision: latest, previous: current.revision };
}

export async function hasLocalTarget(word: string): Promise<boolean> {
  try {
    return (await getWordTargets(word)) !== null;
  } catch {
    return false;
  }
}

export async function downloadLocalScorer(
  onProgress?: (p: { loaded: number; total: number }) => void,
): Promise<void> {
  if (onProgress) progressListeners.add(onProgress);
  try {
    await ensureLoaded();
  } catch (err) {
    if (err instanceof LocalScoreError && err.code === 'unsupported') throw err;
    throw new LocalScoreError('load-failed', err instanceof Error ? err.message : undefined);
  } finally {
    if (onProgress) progressListeners.delete(onProgress);
  }
}

export async function removeLocalScorer(): Promise<void> {
  if (worker) {
    try {
      worker.postMessage({ type: 'free' } satisfies WorkerRequest);
    } catch {
      // terminate below releases the memory anyway
    }
  }
  stopWorker();
  try {
    if (typeof caches !== 'undefined') await caches.delete(SCORER_CACHE_NAME);
  } catch {
    // nothing to remove
  }
}

async function decodeTo16k(blob: Blob): Promise<Float32Array> {
  let audio: AudioBuffer;
  const ctx = new AudioContext();
  try {
    audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  } catch {
    throw new LocalScoreError('decode-failed', 'Could not decode the recording');
  } finally {
    void ctx.close().catch(() => {});
  }
  try {
    const length = Math.max(Math.ceil(audio.duration * 16000), 1);
    const offline = new OfflineAudioContext(1, length, 16000);
    const src = offline.createBufferSource();
    src.buffer = audio;
    src.connect(offline.destination);
    src.start();
    return (await offline.startRendering()).getChannelData(0).slice();
  } catch {
    throw new LocalScoreError('decode-failed', 'Could not resample the recording');
  }
}

export async function scoreWordLocal(
  blob: Blob,
  input: { target: string; pairWord?: string | null },
): Promise<LocalWordResult> {
  if (!isLocalScorerSupported()) throw new LocalScoreError('unsupported');

  let targetEntry;
  let pairEntry = null;
  try {
    targetEntry = await getWordTargets(input.target);
    if (input.pairWord) pairEntry = await getWordTargets(input.pairWord);
  } catch {
    throw new LocalScoreError('no-target', 'Pronunciation targets could not be loaded');
  }
  if (!targetEntry) throw new LocalScoreError('no-target', `No target for "${input.target}"`);

  const samples = await decodeTo16k(blob);
  await ensureLoaded();

  const targets = pairEntry ? [targetEntry.carrier, pairEntry.carrier] : [targetEntry.carrier];
  let reply: WorkerReply;
  try {
    reply = await request(
      reqId => ({ type: 'score', reqId, samples, targets }),
      SCORE_TIMEOUT_MS,
      'score-failed',
      [samples.buffer],
    );
  } catch (err) {
    throw err instanceof LocalScoreError ? err : new LocalScoreError('score-failed');
  }
  if (reply.type !== 'scored') throw new LocalScoreError('score-failed');

  const [targetResult, pairResult] = reply.results as SentenceScoreLike[];
  return buildLocalGrade({
    target: input.target,
    pairWord: input.pairWord,
    targetResult,
    pairResult: pairResult ?? null,
  });
}

export async function scoreSentenceLocal(
  blob: Blob,
  input: { target: string },
): Promise<LocalSentenceResult> {
  if (!isLocalScorerSupported()) throw new LocalScoreError('unsupported');

  let targetEntry;
  try {
    targetEntry = await getSentenceTarget(input.target);
  } catch {
    throw new LocalScoreError('no-target', 'Sentence targets could not be loaded');
  }
  if (!targetEntry) throw new LocalScoreError('no-target', `No target for "${input.target}"`);

  const samples = await decodeTo16k(blob);
  await ensureLoaded();

  let reply: WorkerReply;
  try {
    reply = await request(
      reqId => ({ type: 'score', reqId, samples, targets: [targetEntry] }),
      SENTENCE_SCORE_TIMEOUT_MS,
      'score-failed',
      [samples.buffer],
    );
  } catch (err) {
    throw err instanceof LocalScoreError ? err : new LocalScoreError('score-failed');
  }
  if (reply.type !== 'scored') throw new LocalScoreError('score-failed');

  return buildSentenceGrade({ target: input.target, result: reply.results[0] as SentenceScoreLike });
}
