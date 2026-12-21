// Pure grading of a spoken word against its target. Browser speech engines
// are text-only, so this cannot hear a vowel directly. It does three things
// to be fair to the learner:
//   1. reads every alternative the engine offered, not only the top one;
//   2. finds the target inside a short phrase ("I say ship");
//   3. notices when the engine heard the other word of the minimal pair, which
//      is the most useful feedback for a vowel contrast.

import { combinedSimilarity } from './fuzzy';

export type Verdict = 'pass' | 'close' | 'miss';

export interface HeardAlternative {
  transcript: string;
  confidence: number;
}

export interface GradeInput {
  target: string;
  // The other word of the minimal pair, when the drill knows it.
  pairWord?: string | null;
  alternatives: HeardAlternative[];
}

export interface GradeResult {
  verdict: Verdict;
  // The text shown to the learner as "heard".
  heard: string;
  similarity: number;
  // True when the engine heard the pair word and not the target.
  heardPairWord: boolean;
}

export const PASS_THRESHOLD = 0.85;
export const CLOSE_THRESHOLD = 0.6;

// Words that sound the same as the key. Each list holds only true
// homophones in US English. Never add a minimal pair here (pool/pull).
const HOMOPHONES: Record<string, string[]> = {
  shoe: ['shoo'],
  blue: ['blew'],
  new: ['knew', 'gnu'],
  two: ['to', 'too'],
  too: ['to', 'two'],
  to: ['too', 'two'],
  see: ['sea'],
  sea: ['see'],
  meet: ['meat'],
  meat: ['meet'],
  beach: ['beech'],
  feet: ['feat'],
  feat: ['feet'],
  peace: ['piece'],
  piece: ['peace'],
  week: ['weak'],
  weak: ['week'],
  read: ['reed'],
  reed: ['read'],
  steel: ['steal'],
  steal: ['steel'],
  would: ['wood'],
  wood: ['would'],
  hear: ['here'],
  here: ['hear'],
  right: ['write'],
  write: ['right'],
  no: ['know'],
  know: ['no'],
  knight: ['night'],
  night: ['knight'],
  flower: ['flour'],
  flour: ['flower'],
  hour: ['our'],
  our: ['hour'],
  son: ['sun'],
  sun: ['son'],
  by: ['buy', 'bye'],
  buy: ['by', 'bye'],
};

export function normalizeSpoken(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokens(text: string): string[] {
  return normalizeSpoken(text).split(' ').filter(Boolean);
}

function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  return (HOMOPHONES[b] ?? []).includes(a);
}

export function classify(sim: number): Verdict {
  if (sim >= PASS_THRESHOLD) return 'pass';
  if (sim >= CLOSE_THRESHOLD) return 'close';
  return 'miss';
}

export function gradeAttempt(input: GradeInput): GradeResult {
  const target = normalizeSpoken(input.target);
  const pair = input.pairWord ? normalizeSpoken(input.pairWord) : '';
  const alts = input.alternatives
    .map((a) => ({ ...a, norm: normalizeSpoken(a.transcript) }))
    .filter((a) => a.norm.length > 0);

  if (!target || alts.length === 0) {
    return { verdict: 'miss', heard: alts[0]?.transcript.trim() ?? '', similarity: 0, heardPairWord: false };
  }

  const multiWord = target.includes(' ');
  const first = alts[0].transcript.trim();

  // 1. Exact (or homophone) match anywhere in any alternative.
  for (const a of alts) {
    const hit = multiWord
      ? a.norm.includes(target) || sameWord(a.norm, target)
      : tokens(a.norm).some((t) => sameWord(t, target));
    if (hit) return { verdict: 'pass', heard: a.transcript.trim(), similarity: 1, heardPairWord: false };
  }

  // 2. The engine heard the other word of the pair: a clear vowel miss.
  if (pair && pair !== target) {
    for (const a of alts) {
      if (tokens(a.norm).some((t) => sameWord(t, pair))) {
        return { verdict: 'miss', heard: a.transcript.trim(), similarity: combinedSimilarity(pair, target), heardPairWord: true };
      }
    }
  }

  // 3. Closest token (or whole phrase) over every alternative.
  let best = 0;
  let bestHeard = first;
  for (const a of alts) {
    const candidates = multiWord ? [a.norm] : tokens(a.norm);
    for (const c of candidates) {
      const sim = combinedSimilarity(c, target);
      if (sim > best) {
        best = sim;
        bestHeard = a.transcript.trim();
      }
    }
  }
  return { verdict: classify(best), heard: bestHeard, similarity: best, heardPairWord: false };
}

export function verdictMessage(result: GradeResult, target: string, pairWord?: string | null): string {
  const heard = result.heard || '...';
  if (result.verdict === 'pass') return `Good. Heard "${heard}".`;
  if (result.heardPairWord && pairWord) {
    return `Heard "${heard}". That is the other word of the pair (${target} vs ${pairWord}). Listen to both, then try again.`;
  }
  if (result.verdict === 'close') return `Close. Heard "${heard}". Try again and focus on the target sound.`;
  return `Heard "${heard}". Try again. Listen to the model first.`;
}
