// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
import type { PhonemeContent } from '../phonemes';

export const STOPS_NASALS_CONTENT: Record<string, PhonemeContent> = {
  'p': {
    exampleWords: [
      'pie', 'pen', 'map', 'park', 'paper', 'happy', 'apple', 'people', 'stop', 'cup', 'help', 'hope', 'sleep', 'puppy',
    ],
    minimalPairs: [
      ['pin', 'bin'],
      ['pat', 'bat'],
      ['pie', 'buy'],
      ['pad', 'bad'],
      ['rope', 'robe'],
      ['cap', 'cab'],
      ['pack', 'back'],
      ['peach', 'beach'],
      ['lap', 'lab'],
    ],
    contrastWith: 'b',
    spellingPatterns: [
      {
        pattern: 'p',
        examples: ['pen', 'paper', 'people', 'stop', 'help'],
        note: 'The most common spelling. In psychology, receipt and cupboard the p is silent.',
        exceptions: ['phone', 'photo', 'psychology', 'receipt', 'cupboard'],
      },
      {
        pattern: 'pp',
        examples: ['happy', 'apple', 'puppy', 'supper'],
        note: 'Double p keeps the vowel before it short. It is still one /p/ sound.',
      },
    ],
    howTo: [
      'Close your lips tightly. Keep your tongue relaxed.',
      'Build up air behind your lips. Do not use your voice.',
      'Open your lips fast to let the air burst out.',
      'At the start of a stressed syllable (pen, paper), add a small puff of air. Put your hand in front of your mouth to feel it.',
    ],
    commonMistakes: [
      'Saying /b/ for /p/, so "pin" sounds like "bin". Check that your throat does not buzz and add the puff of air.',
      'Dropping the final p in words like "stop", "help" and "cup". Close your lips at the end, even if you do not release the air.',
      'No puff of air at the start of "pie" or "paper". It then sounds like /b/ to English ears.',
    ],
  },

  'b': {
    exampleWords: [
      'bed', 'big', 'boy', 'bus', 'buy', 'baby', 'table', 'rabbit', 'job', 'web', 'club', 'rubber', 'ribbon', 'hobby',
    ],
    minimalPairs: [
      ['bin', 'pin'],
      ['bat', 'pat'],
      ['buy', 'pie'],
      ['bad', 'pad'],
      ['robe', 'rope'],
      ['cab', 'cap'],
      ['back', 'pack'],
      ['beach', 'peach'],
      ['lab', 'lap'],
    ],
    contrastWith: 'p',
    spellingPatterns: [
      {
        pattern: 'b',
        examples: ['bed', 'baby', 'table', 'job', 'club'],
        note: 'The most common spelling.',
        exceptions: ['lamb', 'climb', 'comb', 'thumb', 'doubt', 'debt'],
      },
      {
        pattern: 'bb',
        examples: ['rabbit', 'hobby', 'rubber', 'ribbon'],
        note: 'Double b keeps the vowel before it short. It is still one /b/ sound.',
      },
    ],
    howTo: [
      'Close your lips tightly, like for /p/.',
      'Turn on your voice. Your throat should buzz.',
      'Open your lips to let the air go. There is no big puff of air.',
      'At the end of a word (job, web), keep the voice on until your lips are closed.',
    ],
    commonMistakes: [
      'Saying /p/ for /b/, so "bad" sounds like "pad". Keep your voice on from the first moment.',
      'Dropping the final b in words like "job" and "club". Close your lips at the end of the word.',
      'Adding a big puff of air. /b/ is softer than /p/.',
    ],
  },

  't': {
    exampleWords: [
      'tea', 'ten', 'two', 'take', 'time', 'top', 'today', 'after', 'hotel', 'story', 'cat', 'hat', 'night', 'street',
    ],
    minimalPairs: [
      ['tip', 'dip'],
      ['tie', 'die'],
      ['ten', 'den'],
      ['town', 'down'],
      ['time', 'dime'],
      ['write', 'ride'],
      ['seat', 'seed'],
      ['bet', 'bed'],
      ['cart', 'card'],
      ['mat', 'mad'],
    ],
    contrastWith: 'd',
    spellingPatterns: [
      {
        pattern: 't',
        examples: ['ten', 'take', 'hotel', 'cat', 'night'],
        note: 'The most common spelling.',
        exceptions: ['nation', 'question', 'castle', 'listen'],
      },
      {
        pattern: 'tt',
        examples: ['attack', 'kitten'],
        note: 'Double t keeps the vowel before it short. It is still one /t/ sound.',
      },
    ],
    howTo: [
      'Put the tip of your tongue on the ridge behind your top teeth.',
      'Hold the air behind your tongue. Do not use your voice.',
      'Pull your tongue down fast to let the air burst out.',
      'At the start of a stressed syllable (ten, take), add a small puff of air. Between vowels, US speakers often say a quick /d/-like flap (water, city). That is normal.',
    ],
    commonMistakes: [
      'Dropping the final t in words like "night", "cat" and "eat". Touch your tongue to the ridge at the end, even without a burst.',
      'Saying /d/ for /t/, so "tip" sounds like "dip". Keep your voice off and add the puff of air.',
      'Putting the tongue between the teeth, which makes it sound like /th/.',
    ],
  },

  'd': {
    exampleWords: [
      'do', 'day', 'dog', 'door', 'down', 'today', 'window', 'ready', 'made', 'bed', 'good', 'red', 'hand', 'middle',
    ],
    minimalPairs: [
      ['dip', 'tip'],
      ['die', 'tie'],
      ['den', 'ten'],
      ['down', 'town'],
      ['dime', 'time'],
      ['ride', 'write'],
      ['seed', 'seat'],
      ['bed', 'bet'],
      ['card', 'cart'],
      ['mad', 'mat'],
    ],
    contrastWith: 't',
    spellingPatterns: [
      {
        pattern: 'd',
        examples: ['day', 'door', 'window', 'red', 'hand'],
        note: 'The most common spelling.',
        exceptions: ['judge', 'bridge', 'wednesday'],
      },
      {
        pattern: 'dd',
        examples: ['address', 'middle'],
        note: 'Double d keeps the vowel before it short. It is still one /d/ sound.',
      },
      {
        pattern: 'ed',
        examples: ['played', 'cleaned', 'opened'],
        note: 'After a voiced sound, the ending -ed says /d/.',
        exceptions: ['stopped', 'walked', 'wanted'],
      },
    ],
    howTo: [
      'Put the tip of your tongue on the ridge behind your top teeth, like for /t/.',
      'Turn on your voice. Your throat should buzz.',
      'Pull your tongue down to let the air go. There is no puff of air.',
      'At the end of a word (red, hand), keep the voice on and touch the ridge.',
    ],
    commonMistakes: [
      'Dropping the final d in words like "good", "hand" and "played". Always finish the word with your tongue on the ridge.',
      'Saying /t/ for /d/, so "down" sounds like "town". Keep your voice on from the first moment.',
      'Saying "played" as "play". The ending -ed must add a /d/ sound.',
    ],
  },

  'k': {
    exampleWords: [
      'key', 'cat', 'car', 'king', 'cake', 'back', 'book', 'school', 'kitchen', 'make', 'weekend', 'cup', 'duck', 'cold',
    ],
    minimalPairs: [
      ['back', 'bag'],
      ['cap', 'gap'],
      ['coat', 'goat'],
      ['cold', 'gold'],
      ['class', 'glass'],
      ['came', 'game'],
      ['cot', 'got'],
      ['curl', 'girl'],
      ['duck', 'dug'],
      ['pick', 'pig'],
    ],
    contrastWith: 'ɡ',
    spellingPatterns: [
      {
        pattern: 'k',
        examples: ['key', 'king', 'make', 'weekend'],
        note: 'Common before e, i and y, and at the end of a word.',
        exceptions: ['knee', 'know', 'knife'],
      },
      {
        pattern: 'c',
        examples: ['cat', 'car', 'cold', 'cup', 'cake'],
        note: 'The letter c says /k/ before a, o, u and before a consonant.',
        exceptions: ['city', 'nice', 'ice'],
      },
      {
        pattern: 'ck',
        examples: ['back', 'duck', 'pick', 'tack'],
        note: 'Used right after a short vowel, at the end of a word.',
      },
      {
        pattern: 'ch',
        examples: ['school', 'character', 'chorus', 'stomach'],
        note: 'In words from Greek, ch says /k/.',
        exceptions: ['chair', 'cheese'],
      },
    ],
    howTo: [
      'Lift the back of your tongue to touch the soft part of your mouth, high at the back.',
      'Hold the air. Do not use your voice.',
      'Drop your tongue fast to let the air burst out.',
      'At the start of a stressed syllable (key, car), add a small puff of air.',
    ],
    commonMistakes: [
      'Dropping the final k in words like "book", "back" and "make". Lift the back of your tongue at the end, even without a burst.',
      'Saying /ɡ/ for /k/, so "back" sounds like "bag". Keep your voice off.',
      'Reading c as /s/ in words like "cold" or "cup". Before a, o and u, c says /k/.',
    ],
  },

  'ɡ': {
    exampleWords: [
      'go', 'get', 'good', 'game', 'girl', 'green', 'again', 'begin', 'ago', 'bag', 'big', 'dog', 'finger', 'bigger',
    ],
    minimalPairs: [
      ['bag', 'back'],
      ['gap', 'cap'],
      ['goat', 'coat'],
      ['gold', 'cold'],
      ['glass', 'class'],
      ['game', 'came'],
      ['got', 'cot'],
      ['girl', 'curl'],
      ['dug', 'duck'],
      ['pig', 'pick'],
    ],
    contrastWith: 'k',
    spellingPatterns: [
      {
        pattern: 'g',
        examples: ['go', 'get', 'good', 'again', 'dog'],
        note: 'Says /ɡ/ before a, o, u and before a consonant. Before e, i and y it is often /dʒ/.',
        exceptions: ['giant', 'gym', 'gentle', 'age'],
      },
      {
        pattern: 'gg',
        examples: ['bigger', 'giggle', 'trigger'],
        note: 'Double g keeps the vowel before it short. It is still one /ɡ/ sound.',
      },
      {
        pattern: 'gu',
        examples: ['guess', 'guitar', 'guide', 'guest'],
        note: 'The u is silent. It keeps the g hard before e and i.',
      },
      {
        pattern: 'gh',
        examples: ['ghost'],
        note: 'In a few words, gh says /ɡ/ at the start.',
        exceptions: ['night', 'laugh'],
      },
    ],
    howTo: [
      'Lift the back of your tongue to touch the soft part of your mouth, like for /k/.',
      'Turn on your voice. Your throat should buzz.',
      'Drop your tongue to let the air go. There is no big puff of air.',
      'At the end of a word (bag, dog), keep the voice on until your tongue touches.',
    ],
    commonMistakes: [
      'Saying /k/ for /ɡ/, so "bag" sounds like "back". Turn your voice on early.',
      'Dropping the final g in words like "big" and "dog". Lift the back of your tongue at the end.',
      'Saying /dʒ/ for /ɡ/ in words like "girl" or "get". Before e and i, g can be /ɡ/ or /dʒ/. Learn each word.',
    ],
  },

  'm': {
    exampleWords: [
      'me', 'man', 'mom', 'moon', 'make', 'time', 'name', 'home', 'swim', 'farm', 'summer', 'lemon', 'hammer', 'common',
    ],
    minimalPairs: [
      ['mine', 'nine'],
      ['map', 'nap'],
      ['meet', 'neat'],
      ['mice', 'nice'],
      ['might', 'night'],
      ['same', 'sane'],
      ['dime', 'dine'],
      ['rum', 'run'],
    ],
    contrastWith: 'n',
    spellingPatterns: [
      {
        pattern: 'm',
        examples: ['me', 'man', 'moon', 'home', 'swim'],
        note: 'The most common spelling.',
      },
      {
        pattern: 'mm',
        examples: ['summer', 'hammer', 'common', 'swimming'],
        note: 'Double m keeps the vowel before it short. It is still one /m/ sound.',
      },
      {
        pattern: 'mb',
        examples: ['lamb', 'climb', 'thumb', 'comb'],
        note: 'At the end of a word, the b is silent. Only /m/ is said.',
        exceptions: ['number', 'member', 'december'],
      },
      {
        pattern: 'mn',
        examples: ['autumn', 'column', 'hymn'],
        note: 'At the end of a word, the n is silent. Only /m/ is said.',
      },
    ],
    howTo: [
      'Close your lips, like for /p/ and /b/.',
      'Turn on your voice. Your throat should buzz.',
      'Let the air go out through your nose, not your mouth. Hum to check.',
      'At the end of a word (home, swim), keep your lips closed. Do not open them to add a vowel.',
    ],
    commonMistakes: [
      'Not closing the lips at the end of a word, so "swim" sounds like "swin". Close your lips and hold the hum.',
      'Saying /n/ for /m/, so "mine" sounds like "nine". Check that your lips touch.',
      'Adding a short vowel after final m (home-uh). Stop the sound with closed lips.',
    ],
  },

  'n': {
    exampleWords: [
      'no', 'new', 'name', 'nice', 'sun', 'ten', 'rain', 'phone', 'any', 'funny', 'dinner', 'banana', 'moon', 'know',
    ],
    minimalPairs: [
      ['nine', 'mine'],
      ['nap', 'map'],
      ['neat', 'meet'],
      ['nice', 'mice'],
      ['night', 'might'],
      ['sane', 'same'],
      ['dine', 'dime'],
      ['run', 'rum'],
    ],
    contrastWith: 'm',
    spellingPatterns: [
      {
        pattern: 'n',
        examples: ['no', 'new', 'sun', 'rain', 'phone'],
        note: 'The most common spelling. Before k or g, n says /ŋ/ instead (think, finger).',
        exceptions: ['think', 'bank', 'finger'],
      },
      {
        pattern: 'nn',
        examples: ['dinner', 'funny', 'tunnel'],
        note: 'Double n keeps the vowel before it short. It is still one /n/ sound.',
      },
      {
        pattern: 'kn',
        examples: ['know', 'knee', 'knife', 'knock'],
        note: 'The k is silent at the start of a word.',
      },
      {
        pattern: 'gn',
        examples: ['sign', 'design'],
        note: 'The g is silent in these words.',
      },
    ],
    howTo: [
      'Put the tip of your tongue on the ridge behind your top teeth, like for /t/ and /d/.',
      'Turn on your voice. Your throat should buzz.',
      'Let the air go out through your nose. Your mouth stays closed by your tongue.',
      'At the end of a word (sun, rain), keep your tongue on the ridge until the sound ends.',
    ],
    commonMistakes: [
      'Not touching the ridge at the end of a word, so "sun" sounds like "su" or "sung". Press your tongue up to the ridge.',
      'Saying /l/ for /n/ at the start of a word, so "no" sounds like "low". Let the air go through your nose.',
      'Saying /m/ for /n/. Your lips should stay open and relaxed.',
    ],
  },

  'ŋ': {
    exampleWords: [
      'sing', 'song', 'long', 'thing', 'ring', 'king', 'young', 'singer', 'morning', 'think', 'bank', 'drink', 'finger', 'angry',
    ],
    minimalPairs: [
      ['sing', 'sin'],
      ['thing', 'thin'],
      ['king', 'kin'],
      ['wing', 'win'],
      ['sung', 'sun'],
      ['rung', 'run'],
      ['bang', 'ban'],
      ['rang', 'ran'],
      ['fang', 'fan'],
    ],
    contrastWith: 'n',
    spellingPatterns: [
      {
        pattern: 'ng',
        examples: ['sing', 'song', 'long', 'young', 'morning'],
        note: 'At the end of a word, ng says one sound /ŋ/. Do not add a /ɡ/.',
        exceptions: ['danger', 'ginger', 'orange'],
      },
      {
        pattern: 'nk',
        examples: ['think', 'bank', 'drink', 'uncle'],
        note: 'The n says /ŋ/. Then the k says /k/.',
      },
      {
        pattern: 'ng + vowel',
        examples: ['singer', 'bringing', 'hanging'],
        note: 'When you add -er or -ing to a verb, you still say /ŋ/ with no /ɡ/.',
      },
      {
        pattern: 'ngr, ngl',
        examples: ['finger', 'angry', 'hungry', 'english'],
        note: 'Inside a word, ng often says /ŋ/ plus /ɡ/.',
      },
    ],
    howTo: [
      'Lift the back of your tongue to touch the soft part of your mouth, like for /k/.',
      'Turn on your voice. Your throat should buzz.',
      'Let the air go out through your nose. Keep the tip of your tongue down, behind your bottom teeth.',
      'At the end of a word (sing, long), stop at the nasal sound. Do not add a /ɡ/ or a /k/.',
    ],
    commonMistakes: [
      'Saying /n/ for /ŋ/, so "sing" sounds like "sin". Keep the tip of your tongue down and lift the back.',
      'Adding a hard /ɡ/ at the end, so "sing" sounds like "sing-g". The sound ends with the hum.',
      'Dropping the ending of -ing words ("morning" as "mornin"). Say /ŋ/ clearly.',
    ],
  },
};
