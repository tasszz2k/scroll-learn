// US sounds added after the first 43: r-colored vowels and the two American
// forms of t.
import type { PhonemeContent } from '../phonemes';

export const AMERICAN_EXTRAS_CONTENT: Record<string, PhonemeContent> = {
  'ɚ': {
    spellingPatterns: [
      { pattern: 'er', examples: ['teacher', 'mother', 'better', 'summer'], note: 'The most common spelling, mostly at the end of a word.' },
      { pattern: 'or, ar, ur', examples: ['doctor', 'color', 'dollar', 'sugar'], note: 'In a weak syllable these all sound the same.' },
    ],
    contrastWith: 'ə',
    howTo: ['Say a schwa, then pull the tongue back for r at the same time.', 'Keep it short and quiet. The stress is on another syllable.'],
    commonMistakes: ['Dropping the r, so "tuner" sounds like "tuna".', 'Making it as long and strong as the /ɝː/ in "bird".'],
  },
  'ɑːr': {
    spellingPatterns: [
      { pattern: 'ar', examples: ['car', 'star', 'park', 'farm'], note: 'The regular spelling.', exceptions: ['war', 'warm', 'care'] },
      { pattern: 'ear', examples: ['heart'], note: 'Rare.', exceptions: ['hear', 'learn', 'bear'] },
    ],
    contrastWith: 'ɑː',
    howTo: ['Start with the open /ɑː/ of "hot".', 'Pull the tongue back and round the lips a little for r.'],
    commonMistakes: ['Dropping the r, so "cart" sounds like "cot".', 'Adding a tapped r at the end.'],
  },
  'ɔːr': {
    spellingPatterns: [
      { pattern: 'or, ore', examples: ['for', 'short', 'more', 'store'], note: 'The regular spelling.', exceptions: ['work', 'word', 'color'] },
      { pattern: 'oor, our', examples: ['door', 'floor', 'four'], note: 'A small group of common words.', exceptions: ['poor', 'hour', 'our'] },
    ],
    contrastWith: 'ɔː',
    howTo: ['Round your lips as for the vowel in "law".', 'Pull the tongue back for r before the sound ends.'],
    commonMistakes: ['Dropping the r, so "sport" sounds like "spot".', 'Saying /oʊ/ first, so "for" sounds like "foe-r".'],
  },
  't̬': {
    spellingPatterns: [
      { pattern: 't', examples: ['water', 'city', 'later', 'party'], note: 'Between vowels, when the second syllable is weak.', exceptions: ['attack', 'hotel'] },
      { pattern: 'tt', examples: ['better', 'letter', 'butter', 'little'], note: 'The same rule for a double t.', exceptions: ['attend'] },
    ],
    contrastWith: 't',
    howTo: ['Touch the ridge with the tongue tip and let go at once.', 'Keep the voice on. Do not push out air.'],
    commonMistakes: ['Saying a strong British t with a puff of air.', 'Holding the tongue too long, so it becomes a full d.'],
  },
  'ʔ': {
    spellingPatterns: [
      { pattern: 't + en, on', examples: ['button', 'cotton', 'written', 'eaten'], note: 'A t before a weak n sound.', exceptions: ['ten', 'attend'] },
      { pattern: 't + ain', examples: ['mountain', 'certain'], note: 'The ending is weak, so the t is held.', exceptions: ['contain', 'maintain'] },
    ],
    contrastWith: 't',
    howTo: ['Start to say t, but close the throat and do not release it.', 'Go straight into the n through your nose.'],
    commonMistakes: ['Releasing a clear t: "but-ton".', 'Saying a flap d: "budden".'],
  },
};
