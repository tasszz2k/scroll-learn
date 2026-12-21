import type { SentenceScoreLike } from './verdict';

export type WorkerRequest =
  | { type: 'load'; reqId: number; modelUrl: string; bundleUrl: string }
  // Loads a candidate model next to nothing else, scores built-in test audio,
  // then frees it. The result says whether the candidate is safe to switch to.
  | { type: 'trial'; reqId: number; modelUrl: string; bundleUrl: string; target: object; expectedWords: number }
  | { type: 'score'; reqId: number; samples: Float32Array; targets: object[] }
  | { type: 'free' };

export type WorkerReply =
  | { type: 'progress'; reqId: number; loaded: number; total: number }
  | { type: 'loaded'; reqId: number }
  | { type: 'trialed'; reqId: number; problem: string | null }
  | { type: 'scored'; reqId: number; results: SentenceScoreLike[] }
  | { type: 'error'; reqId: number; code: 'load-failed' | 'not-ready' | 'score-failed'; message: string };
