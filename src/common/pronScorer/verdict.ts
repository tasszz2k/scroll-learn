// Pure mapping from on-device scorer output to the existing GradeResult.
// No chrome or DOM access, so it is fully unit tested.

import type { GradeResult, Verdict } from '../pronGrade';

export interface PhoneLike {
  ipa: string;
  prob: number;
}

export interface WordLike {
  text: string;
  prob: number;
  omitted?: boolean;
  phones: PhoneLike[];
}

export interface SentenceScoreLike {
  prob: number;
  words: WordLike[];
}

export interface LocalWordResult {
  grade: GradeResult;
  wordProb: number;
  phones: PhoneLike[];
  weakest: PhoneLike | null;
  tip?: string;
}

export interface BuildLocalGradeInput {
  target: string;
  pairWord?: string | null;
  targetResult: SentenceScoreLike;
  pairResult?: SentenceScoreLike | null;
}

export const PASS_WORD_PROB = 0.5;
export const PASS_MIN_PHONE_PROB = 0.35;
export const CLOSE_WORD_PROB = 0.3;
export const PAIR_MARGIN = 0.15;
// The word-level model sometimes rejects a word whose every sound it accepts
// (about 3 in 100 words, per the Pronunciada score docs). Real engine runs
// showed a clean "sheep" at word 0.25 with sounds at 0.72 or more, so strong
// sounds can rescue a weak word score down to this floor.
export const RESCUE_WORD_PROB = 0.2;
export const RESCUE_MIN_PHONE_PROB = 0.6;
export const WEAK_PHONE_PROB = 0.5;

// The scored phrase is "I say <word>", so the word we grade is the last one.
// Matching by text first keeps this correct if the engine splits the phrase
// differently.
function pickWord(result: SentenceScoreLike, text: string): WordLike | null {
  const words = result.words ?? [];
  if (words.length === 0) return null;
  const wanted = text.trim().toLowerCase();
  for (let i = words.length - 1; i >= 0; i--) {
    if (words[i].text.trim().toLowerCase() === wanted) return words[i];
  }
  return words[words.length - 1];
}

function weakestPhone(phones: PhoneLike[]): PhoneLike | null {
  let weakest: PhoneLike | null = null;
  for (const p of phones) {
    if (p.prob < WEAK_PHONE_PROB && (!weakest || p.prob < weakest.prob)) weakest = p;
  }
  return weakest;
}

export function buildLocalGrade(input: BuildLocalGradeInput): LocalWordResult {
  const { target, pairWord, targetResult, pairResult } = input;
  const word = pickWord(targetResult, target);

  if (!word) {
    return {
      grade: { verdict: 'miss', heard: target, similarity: 0, heardPairWord: false },
      wordProb: 0,
      phones: [],
      weakest: null,
      tip: 'No word was found in the recording. Say it again.',
    };
  }

  const omitted = word.omitted === true;
  const wordProb = word.prob;
  const phones = (word.phones ?? []).map(p => ({ ipa: p.ipa, prob: p.prob }));
  const weakest = weakestPhone(phones);
  const minPhone = phones.length > 0 ? Math.min(...phones.map(p => p.prob)) : 1;

  let verdict: Verdict;
  const soundsRescueWord = phones.length > 0 && wordProb >= RESCUE_WORD_PROB && minPhone >= RESCUE_MIN_PHONE_PROB;
  if (!omitted && ((wordProb >= PASS_WORD_PROB && minPhone >= PASS_MIN_PHONE_PROB) || soundsRescueWord)) verdict = 'pass';
  else if (!omitted && wordProb >= CLOSE_WORD_PROB) verdict = 'close';
  else verdict = 'miss';

  let heardPairWord = false;
  if (pairWord && pairResult) {
    const pairScored = pickWord(pairResult, pairWord);
    if (pairScored && !pairScored.omitted && pairScored.prob - wordProb >= PAIR_MARGIN) {
      heardPairWord = true;
      if (verdict === 'pass') verdict = 'close';
    }
  }

  const heard = verdict !== 'miss' ? target : heardPairWord && pairWord ? pairWord : target;

  let tip: string | undefined;
  if (heardPairWord && pairWord) tip = `This sounded closer to "${pairWord}".`;
  else if (omitted) tip = 'The word was not heard clearly. Say it again.';
  else if (weakest) tip = `Weak sound: /${weakest.ipa}/. Say it again slowly.`;

  return {
    grade: { verdict, heard, similarity: wordProb, heardPairWord },
    wordProb,
    phones,
    weakest,
    tip,
  };
}

// Sentence grading. Thresholds are untuned on real learners, like the word
// ones above, so keep them in one place.
export const SENTENCE_PASS_PROB = 0.5;
export const SENTENCE_CLOSE_PROB = 0.3;
// A word under this score counts as missed, like an omitted word.
export const SENTENCE_WEAK_WORD_PROB = 0.3;

export interface SentenceWordScore {
  text: string;
  prob: number;
  omitted: boolean;
  phones: PhoneLike[];
}

export interface LocalSentenceResult {
  grade: GradeResult;
  sentenceProb: number;
  words: SentenceWordScore[];
  // The lowest scoring word that needs work, if any.
  weakest: SentenceWordScore | null;
  tip?: string;
}

export function isMissedWord(w: SentenceWordScore): boolean {
  return w.omitted || w.prob < SENTENCE_WEAK_WORD_PROB;
}

function lowestPhone(phones: PhoneLike[]): PhoneLike | null {
  let low: PhoneLike | null = null;
  for (const p of phones) if (!low || p.prob < low.prob) low = p;
  return low;
}

export function buildSentenceGrade(input: { target: string; result: SentenceScoreLike }): LocalSentenceResult {
  const words: SentenceWordScore[] = (input.result.words ?? []).map(w => ({
    text: w.text,
    prob: w.prob,
    omitted: w.omitted === true,
    phones: (w.phones ?? []).map(p => ({ ipa: p.ipa, prob: p.prob })),
  }));
  const sentenceProb = input.result.prob;

  if (words.length === 0) {
    return {
      grade: { verdict: 'miss', heard: '', similarity: 0, heardPairWord: false },
      sentenceProb: 0,
      words,
      weakest: null,
      tip: 'No words were found in the recording. Say it again.',
    };
  }

  const missed = words.filter(isMissedWord);
  // The word model rejects a few good words, so a close result tolerates some.
  const allowedMisses = Math.max(1, Math.floor(words.length / 3));

  let verdict: Verdict;
  if (sentenceProb >= SENTENCE_PASS_PROB && missed.length === 0) verdict = 'pass';
  else if (sentenceProb >= SENTENCE_CLOSE_PROB && missed.length <= allowedMisses) verdict = 'close';
  else verdict = 'miss';

  let weakest: SentenceWordScore | null = null;
  for (const w of words) {
    if (isMissedWord(w) && (!weakest || w.prob < weakest.prob)) weakest = w;
  }

  const heard = verdict === 'pass'
    ? input.target
    : words.filter(w => !w.omitted).map(w => w.text).join(' ');

  let tip: string | undefined;
  if (weakest) {
    const low = weakest.omitted ? null : lowestPhone(weakest.phones);
    tip = weakest.omitted
      ? `The word "${weakest.text}" was not heard. Say the sentence again.`
      : low
        ? `Work on "${weakest.text}". Weak sound: /${low.ipa}/.`
        : `Work on "${weakest.text}".`;
  }

  return {
    grade: { verdict, heard, similarity: sentenceProb, heardPairWord: false },
    sentenceProb,
    words,
    weakest,
    tip,
  };
}
