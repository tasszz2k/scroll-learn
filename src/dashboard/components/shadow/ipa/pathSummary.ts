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
  // The two halves of the star score, 0 to 50 each, rounded down.
  listenPoints: number;
  speakPoints: number;
  // How much of the attempt target is done (0 to 100).
  progressPct: number;
  // Listening and speaking combined; null before any attempt.
  accuracyPct: number | null;
}

export const LISTEN_TARGET = 10;
export const SPEAK_TARGET = 5;

export function soundSummary(entry: IpaProgressEntry | undefined): SoundSummary {
  const total = entry?.total ?? 0;
  const correct = entry?.correct ?? 0;
  const pt = entry?.productionTotal ?? 0;
  const pc = entry?.productionCorrect ?? 0;

  const listenAcc = total > 0 ? correct / total : 0;
  const prodAcc = pt > 0 ? pc / pt : 0;
  const listenCover = Math.min(1, total / LISTEN_TARGET);
  const prodCover = Math.min(1, pt / SPEAK_TARGET);

  const listenScore = 50 * listenAcc * listenCover;
  const speakScore = 50 * prodAcc * prodCover;
  const score = listenScore + speakScore;
  const stars = Math.max(0, Math.min(5, Math.floor(score / 20)));
  const progressPct = Math.round(50 * listenCover + 50 * prodCover);
  const attempts = total + pt;
  const accuracyPct = attempts > 0 ? Math.round(((correct + pc) / attempts) * 100) : null;

  const state: SoundState = isMastered(entry) ? 'mastered' : attempts > 0 ? 'practicing' : 'new';
  const listenPoints = Math.floor(listenScore);
  const speakPoints = Math.floor(speakScore);
  return { state, stars, listenPoints, speakPoints, progressPct, accuracyPct };
}

export function nodeState(node: PathNode, progress: IpaProgress): SoundState {
  if (node.kind === 'sound') return soundSummary(progress[node.symbol]).state;
  const a = soundSummary(progress[node.a]).state;
  const b = soundSummary(progress[node.b]).state;
  if (a === 'mastered' && b === 'mastered') return 'mastered';
  if (a === 'new' && b === 'new') return 'new';
  return 'practicing';
}

// Colour step of a node: not started, then 0-1, 2-3, 4 and 5 stars.
export type StarLevel = 0 | 1 | 2 | 3 | 4;

function soundLevel(entry: IpaProgressEntry | undefined): StarLevel {
  const { state, stars } = soundSummary(entry);
  if (state === 'new') return 0;
  if (stars >= 5) return 4;
  if (stars >= 4) return 3;
  return stars >= 2 ? 2 : 1;
}

// A contrast pair is only as strong as its weaker sound.
export function nodeLevel(node: PathNode, progress: IpaProgress): StarLevel {
  if (node.kind === 'sound') return soundLevel(progress[node.symbol]);
  const a = soundLevel(progress[node.a]);
  const b = soundLevel(progress[node.b]);
  if (a === 0 && b === 0) return 0;
  return Math.max(1, Math.min(a, b)) as StarLevel;
}

// The first node that is not mastered. Null when every node is mastered.
export function currentNodeKey(path: readonly PathNode[], progress: IpaProgress): string | null {
  for (const node of path) {
    if (nodeState(node, progress) !== 'mastered') return nodeKey(node);
  }
  return null;
}
