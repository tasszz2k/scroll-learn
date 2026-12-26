// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
import type { PhonemeContent } from '../phonemes';

export const APPROXIMANTS_CONTENT: Record<string, PhonemeContent> = {
  'l': {
    exampleWords: [
      'leg', 'look', 'love', 'light', 'yellow', 'hello', 'table', 'plane',
      'milk', 'fall', 'feel', 'ball', 'small', 'bell',
    ],
    minimalPairs: [
      ['light', 'right'],
      ['lock', 'rock'],
      ['long', 'wrong'],
      ['collect', 'correct'],
      ['lead', 'read'],
      ['lane', 'rain'],
      ['glass', 'grass'],
      ['fly', 'fry'],
    ],
    contrastWith: 'r',
    spellingPatterns: [
      {
        pattern: 'l',
        examples: ['leg', 'look', 'love', 'light', 'blue', 'plane'],
        note: 'The most common spelling. It is clear at the start of a syllable and dark at the end.',
        exceptions: ['walk', 'talk', 'half', 'calm', 'could'],
      },
      {
        pattern: 'll',
        examples: ['fall', 'bell', 'small', 'hello', 'yellow'],
        note: 'Double l is still one /l/ sound.',
      },
      {
        pattern: 'le (word end)',
        examples: ['table', 'little', 'people', 'apple', 'simple'],
        note: 'The final le is a dark l with no clear vowel before it.',
      },
    ],
    howTo: [
      'Touch the tip of your tongue to the bump behind your top front teeth.',
      'Let the air flow out over the sides of your tongue.',
      'Turn your voice on. Keep your lips relaxed.',
      'At the end of a word, pull the back of your tongue up and keep the tip on the bump (dark l), as in "feel".',
    ],
    commonMistakes: [
      'Mixing up l and r, so "light" sounds like "right".',
      'Dropping the final l, so "feel" sounds like "fee" or "few".',
      'Not touching the tongue tip to the ridge, which gives a vowel-like sound.',
    ],
  },

  'r': {
    exampleWords: [
      'red', 'run', 'road', 'right', 'very', 'rain', 'around', 'rabbit',
      'carry', 'bring', 'bread', 'grass', 'fry', 'correct',
    ],
    minimalPairs: [
      ['right', 'light'],
      ['rock', 'lock'],
      ['wrong', 'long'],
      ['correct', 'collect'],
      ['read', 'lead'],
      ['rain', 'lane'],
      ['grass', 'glass'],
      ['fry', 'fly'],
    ],
    contrastWith: 'l',
    spellingPatterns: [
      {
        pattern: 'r',
        examples: ['red', 'run', 'road', 'very', 'bread', 'bring'],
        note: 'In US English, r is pronounced in every position, also at the end of a word.',
      },
      {
        pattern: 'rr',
        examples: ['carry', 'sorry', 'hurry', 'mirror', 'berry'],
        note: 'Double r is one /r/ sound.',
      },
      {
        pattern: 'wr',
        examples: ['write', 'wrong', 'wrap', 'wrist', 'wrote'],
        note: 'The w is silent.',
      },
      {
        pattern: 'rh',
        examples: ['rhyme', 'rhythm', 'rhino'],
        note: 'The h is silent.',
      },
    ],
    howTo: [
      'Pull your tongue back and up. Do not let the tip touch any part of your mouth.',
      'Bunch the middle of your tongue and keep the sides close to your upper back teeth.',
      'Round your lips a little. Turn your voice on.',
      'Keep the r sound at the end of words too, as in "car" and "door".',
    ],
    commonMistakes: [
      'Tapping or rolling the tongue tip, which sounds like a Vietnamese or Spanish r.',
      'Mixing up r and l, so "right" sounds like "light".',
      'Leaving out the r at the end of a word, so "car" sounds like "ca".',
    ],
  },

  'j': {
    exampleWords: [
      'yes', 'you', 'year', 'yellow', 'young', 'yard', 'music',
      'few', 'onion', 'cute', 'yell', 'yolk', 'view',
    ],
    minimalPairs: [
      ['yam', 'jam'],
      ['yet', 'jet'],
      ['yolk', 'joke'],
      ['year', 'jeer'],
      ['yell', 'gel'],
    ],
    contrastWith: 'dʒ',
    spellingPatterns: [
      {
        pattern: 'y (word start)',
        examples: ['yes', 'yellow', 'young', 'yard', 'year', 'yell'],
        note: 'At the start of a word or syllable, y is a consonant glide.',
      },
      {
        pattern: 'u (as in use)',
        examples: ['music', 'cute', 'human', 'future', 'huge'],
        note: 'The letter u often says "yoo": a quick /j/ then /uː/.',
        exceptions: ['put', 'cut', 'bus'],
      },
      {
        pattern: 'eu / ew',
        examples: ['few', 'europe', 'feud', 'view'],
        note: 'After some consonants, ew and eu begin with a quick /j/.',
      },
      {
        pattern: 'i (as in onion)',
        examples: ['onion', 'million', 'opinion', 'senior', 'junior'],
        note: 'In some words, i before a vowel is a /j/ glide.',
      },
    ],
    howTo: [
      'Lift the middle of your tongue close to the roof of your mouth. Do not touch it.',
      'Spread your lips a little, as for the vowel in "see".',
      'Turn your voice on and glide quickly into the next vowel.',
      'Keep it short. Do not press the tongue to the roof or add a "j" like in "jam".',
    ],
    commonMistakes: [
      'Saying "j" as in "jam" for y, so "yet" sounds like "jet".',
      'Saying z or a buzzing sound instead of the soft glide, so "you" sounds like "zoo".',
      'Dropping the glide, so "music" sounds like "moosic" or "few" sounds like "foo".',
    ],
  },

  'w': {
    exampleWords: [
      'win', 'way', 'water', 'away', 'work', 'west', 'wine', 'window',
      'quick', 'quiet', 'one', 'wait', 'wet', 'went',
    ],
    minimalPairs: [
      ['west', 'vest'],
      ['wine', 'vine'],
      ['wail', 'veil'],
      ['worse', 'verse'],
      ['wet', 'vet'],
      ['went', 'vent'],
    ],
    contrastWith: 'v',
    spellingPatterns: [
      {
        pattern: 'w',
        examples: ['win', 'way', 'water', 'away', 'window', 'wait'],
        note: 'The most common spelling for /w/.',
        exceptions: ['write', 'two', 'answer', 'sword'],
      },
      {
        pattern: 'wh',
        examples: ['what', 'when', 'where', 'why', 'white'],
        note: 'In most US speech, wh sounds like plain /w/.',
        exceptions: ['who', 'whole', 'whose'],
      },
      {
        pattern: 'qu',
        examples: ['quick', 'quiet', 'queen', 'question', 'quite'],
        note: 'The letters qu say /kw/, so /w/ follows the k sound.',
      },
      {
        pattern: 'u (as in language)',
        examples: ['language', 'persuade', 'penguin', 'suite'],
        note: 'After g or s, a u before a vowel can be a /w/ glide.',
      },
      {
        pattern: 'o (as in one)',
        examples: ['one', 'once'],
        note: 'A rare spelling. These words start with /w/ but have no w letter.',
      },
    ],
    howTo: [
      'Round your lips tightly, as if you say "oo".',
      'Raise the back of your tongue toward the soft palate. Do not touch your teeth.',
      'Turn your voice on and open your lips quickly into the next vowel.',
      'Do not let your top teeth touch your bottom lip. That makes a v sound.',
    ],
    commonMistakes: [
      'Saying w as v, so "west" sounds like "vest" and "wine" sounds like "vine".',
      'Not rounding the lips enough, which gives a weak, vowel-like sound.',
      'Adding a vowel before the sound, so "woman" starts with an extra "oo".',
    ],
  },
};
