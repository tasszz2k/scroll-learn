import type { IpaProgress, IpaProgressEntry } from '../../../../common/types';
import { isMastered } from './useIpaProgress';
import { nodeKey, type PathNode } from './pathOrder';

export type SoundState = 'new' | 'practicing' | 'mastered';

export interface SoundSummary {
  state: SoundState;
  // 0 to 5. Half comes from listening accuracy, half from speaking accuracy,
  // each scaled by how many attempts back it (10 listening, 5 speaking), so a
  // single lucky answer cannot earn stars.
  stars: number;
  // How much of the attempt target is done (0 to 100).
  progressPct: number;
  // Listening and speaking combined; null before any attempt.
  accuracyPct: number | null;
}

const LISTEN_TARGET = 10;
const SPEAK_TARGET = 5;

export function soundSummary(entry: IpaProgressEntry | undefined): SoundSummary {
  const total = entry?.total ?? 0;
  const correct = entry?.correct ?? 0;
  const pt = entry?.productionTotal ?? 0;
  const pc = entry?.productionCorrect ?? 0;

  const listenAcc = total > 0 ? correct / total : 0;
  const prodAcc = pt > 0 ? pc / pt : 0;
  const listenCover = Math.min(1, total / LISTEN_TARGET);
  const prodCover = Math.min(1, pt / SPEAK_TARGET);

  const score = 50 * listenAcc * listenCover + 50 * prodAcc * prodCover;
  const stars = Math.max(0, Math.min(5, Math.floor(score / 20)));
  const progressPct = Math.round(50 * listenCover + 50 * prodCover);
  const attempts = total + pt;
  const accuracyPct = attempts > 0 ? Math.round(((correct + pc) / attempts) * 100) : null;

  const state: SoundState = isMastered(entry) ? 'mastered' : attempts > 0 ? 'practicing' : 'new';
  return { state, stars, progressPct, accuracyPct };
}

export function nodeState(node: PathNode, progress: IpaProgress): SoundState {
  if (node.kind === 'sound') return soundSummary(progress[node.symbol]).state;
  const a = soundSummary(progress[node.a]).state;
  const b = soundSummary(progress[node.b]).state;
  if (a === 'mastered' && b === 'mastered') return 'mastered';
  if (a === 'new' && b === 'new') return 'new';
  return 'practicing';
}

// The first node that is not mastered. Null when every node is mastered.
export function currentNodeKey(path: readonly PathNode[], progress: IpaProgress): string | null {
  for (const node of path) {
    if (nodeState(node, progress) !== 'mastered') return nodeKey(node);
  }
  return null;
}
