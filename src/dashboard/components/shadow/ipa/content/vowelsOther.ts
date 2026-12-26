// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
import type { PhonemeContent } from '../phonemes';

export const VOWELS_OTHER_CONTENT: Record<string, PhonemeContent> = {
  'e': {
    exampleWords: [
      'bed', 'red', 'ten', 'head', 'men', 'leg', 'set', 'friend',
      'many', 'best', 'desk', 'bread', 'said', 'any', 'ready', 'breakfast',
    ],
    minimalPairs: [
      ['bed', 'bad'],
      ['pen', 'pan'],
      ['men', 'man'],
      ['set', 'sat'],
      ['pet', 'pat'],
      ['beg', 'bag'],
      ['bet', 'bat'],
      ['said', 'sad'],
    ],
    spellingPatterns: [
      {
        pattern: 'e',
        examples: ['bed', 'red', 'ten', 'men', 'best', 'desk'],
        note: 'The most common spelling. A single e between consonants.',
        exceptions: ['she', 'me', 'the'],
      },
      {
        pattern: 'ea',
        examples: ['head', 'bread', 'ready', 'breakfast'],
        note: 'Common in a small group of words. Most ea words say /iː/ instead.',
        exceptions: ['eat', 'sea', 'read', 'teach'],
      },
      {
        pattern: 'a, ai, ie',
        examples: ['many', 'any', 'said', 'friend'],
        note: 'Rare spellings. Learn them as single words.',
        exceptions: ['man', 'rain', 'field'],
      },
    ],
    contrastWith: 'æ',
    howTo: [
      'Open your mouth a little. Your jaw is half open.',
      'Keep your lips relaxed, not round and not wide.',
      'Put the front of your tongue in the middle, behind your lower teeth.',
      'Say it short. Do not slide into another vowel.',
    ],
    commonMistakes: [
      'Saying /æ/ (bad) for /e/ (bed). Open your mouth less.',
      'Saying /eɪ/ (bay) for /e/. Keep the vowel short and steady.',
      'Saying /ɪ/ (bid) for /e/ (bed). Lower your jaw a little more.',
    ],
  },

  'æ': {
    exampleWords: [
      'cat', 'bad', 'man', 'hat', 'map', 'black', 'apple', 'hand',
      'bank', 'happy', 'family', 'sad', 'bag', 'thank', 'sat',
    ],
    minimalPairs: [
      ['bad', 'bed'],
      ['pan', 'pen'],
      ['man', 'men'],
      ['sat', 'set'],
      ['pat', 'pet'],
      ['bag', 'beg'],
      ['bat', 'bet'],
      ['sad', 'said'],
    ],
    spellingPatterns: [
      {
        pattern: 'a',
        examples: ['cat', 'bad', 'map', 'black', 'apple', 'happy'],
        note: 'The main spelling. A single a in a closed syllable.',
        exceptions: ['father', 'all', 'was', 'many'],
      },
      {
        pattern: 'a before n, m, ng, nk',
        examples: ['man', 'hand', 'bank', 'thank', 'family'],
        note: 'Very common. US speakers often make the vowel longer before n and m.',
        exceptions: ['want', 'many', 'any'],
      },
      {
        pattern: 'au, ai',
        examples: ['laugh', 'plaid'],
        note: 'Rare. Learn these as single words.',
        exceptions: ['caught', 'rain'],
      },
    ],
    contrastWith: 'e',
    howTo: [
      'Open your mouth wide. Drop your jaw down.',
      'Spread your lips a little to the sides.',
      'Keep the front of your tongue low and forward.',
      'Hold it a bit longer than /e/. US speakers often add a slight lift.',
    ],
    commonMistakes: [
      'Saying /e/ (bed) for /æ/ (bad). Open your jaw wider.',
      'Saying /ɑː/ (father) for /æ/. Keep your tongue forward, not back.',
      'Making the vowel too short and tight. Give it more length and space.',
    ],
  },

  'ʌ': {
    exampleWords: [
      'cup', 'sun', 'run', 'cut', 'love', 'come', 'mother', 'money',
      'young', 'jump', 'lunch', 'duck', 'luck', 'country', 'rough',
    ],
    minimalPairs: [
      ['cut', 'cot'],
      ['duck', 'dock'],
      ['luck', 'lock'],
      ['nut', 'not'],
      ['shut', 'shot'],
      ['hut', 'hot'],
      ['stuck', 'stock'],
    ],
    spellingPatterns: [
      {
        pattern: 'u',
        examples: ['cup', 'sun', 'run', 'cut', 'jump', 'lunch'],
        note: 'The most common spelling of /ʌ/ in short words.',
        exceptions: ['put', 'push', 'full', 'use'],
      },
      {
        pattern: 'o',
        examples: ['love', 'come', 'mother', 'money'],
        note: 'Common in everyday words. The o is not said as /ɑː/ or /oʊ/.',
        exceptions: ['go', 'home', 'hot', 'stop'],
      },
      {
        pattern: 'ou',
        examples: ['young', 'country', 'rough'],
        note: 'A short list of words. Learn each word.',
        exceptions: ['out', 'soup', 'four'],
      },
    ],
    contrastWith: 'ɑː',
    howTo: [
      'Open your mouth a little. Keep your jaw relaxed.',
      'Keep your lips neutral. Do not round them.',
      'Rest your tongue in the middle of your mouth.',
      'Say it short and sharp, like a quick "uh".',
    ],
    commonMistakes: [
      'Saying /ɑː/ (hot) for /ʌ/ (hut). Do not open your mouth so wide.',
      'Saying /ʊ/ (put) for /ʌ/ (cup). Do not round your lips.',
      'Saying /uː/ for words with u, such as "sun". The vowel is short.',
    ],
  },

  'ə': {
    exampleWords: [
      'about', 'ago', 'away', 'again', 'sofa', 'banana', 'problem',
      'lemon', 'another', 'today', 'support', 'animal', 'pencil',
      'famous', 'taken',
    ],
    minimalPairs: [
      ['tuna', 'tuner'],
      ['tuba', 'tuber'],
      ['panda', 'pander'],
      ['data', 'dater'],
      ['cheetah', 'cheater'],
    ],
    spellingPatterns: [
      {
        pattern: 'a',
        examples: ['about', 'ago', 'away', 'again', 'sofa', 'banana'],
        note: 'Very common. Any vowel letter can be schwa in an unstressed syllable.',
        exceptions: ['cat', 'make', 'apple'],
      },
      {
        pattern: 'o',
        examples: ['problem', 'lemon', 'today', 'support'],
        note: 'Common. The o in a weak syllable sounds like "uh".',
        exceptions: ['hot', 'go', 'stop'],
      },
      {
        pattern: 'e',
        examples: ['taken', 'pencil', 'second', 'open'],
        note: 'Common in word endings such as -en, -el, -em.',
        exceptions: ['bed', 'ten', 'red'],
      },
      {
        pattern: 'ou, u',
        examples: ['famous', 'dangerous', 'focus', 'support'],
        note: 'Seen in endings such as -ous and -us.',
        exceptions: ['out', 'cup', 'sun'],
      },
    ],
    contrastWith: 'ɜː',
    howTo: [
      'Relax your whole mouth. Use almost no effort.',
      'Keep your lips neutral and your tongue in the middle.',
      'Make it very short and quiet.',
      'Put the stress on the nearby strong syllable, not on the schwa.',
    ],
    commonMistakes: [
      'Saying the full vowel from the spelling, for example "ah-BOWT" for "about".',
      'Stressing every syllable. English uses strong and weak syllables.',
      'Dropping the final r-colored schwa in words like "tuner", so it sounds like "tuna". US speakers keep the r.',
    ],
  },

  'ɜː': {
    exampleWords: [
      'her', 'bird', 'work', 'learn', 'nurse', 'turn', 'first', 'girl',
      'third', 'early', 'burn', 'shirt', 'hurt', 'serve', 'earth', 'church',
    ],
    minimalPairs: [
      ['burn', 'born'],
      ['turn', 'torn'],
      ['curt', 'court'],
      ['bird', 'board'],
      ['heard', 'hoard'],
      ['firm', 'form'],
      ['word', 'ward'],
    ],
    spellingPatterns: [
      {
        pattern: 'er',
        examples: ['her', 'serve', 'term', 'nerve'],
        note: 'Common in short words and word starts.',
        exceptions: ['hear', 'very', 'person'],
      },
      {
        pattern: 'ir',
        examples: ['bird', 'girl', 'first', 'third', 'shirt'],
        note: 'Very regular. Almost every ir word uses this sound.',
        exceptions: ['fire', 'stir', 'airport'],
      },
      {
        pattern: 'ur',
        examples: ['nurse', 'turn', 'hurt', 'burn', 'church'],
        note: 'Very regular.',
        exceptions: ['cure', 'pure', 'during'],
      },
      {
        pattern: 'ear, or (after w)',
        examples: ['learn', 'early', 'earth', 'work', 'word'],
        note: 'ear before a consonant, and or after w, say this sound.',
        exceptions: ['heart', 'bear', 'hear', 'worn'],
      },
    ],
    contrastWith: 'ɔː',
    howTo: [
      'Open your mouth a little. Keep your jaw relaxed.',
      'Pull your tongue back and curl the tip up, close to the roof of your mouth. Do not touch it.',
      'Keep your lips slightly rounded and still.',
      'Hold the sound a little longer. In US English it sounds like one r-colored vowel.',
    ],
    commonMistakes: [
      'Saying a separate vowel and then r, such as "bu-rd". Say one r-colored sound.',
      'Dropping the r and saying a plain /ə/ or /ɔː/. Add the curled tongue.',
      'Saying /ɔː/ for /ɝː/, so "bird" sounds like "board". Round your lips less.',
    ],
  },

  'ɔː': {
    exampleWords: [
      'law', 'saw', 'all', 'talk', 'call', 'walk', 'thought', 'caught', 'bought', 'draw', 'ball', 'fall', 'small', 'long', 'dog',
    ],
    minimalPairs: [
      ['law', 'low'],
      ['saw', 'so'],
      ['ball', 'bowl'],
      ['call', 'coal'],
      ['dog', 'dug'],
      ['long', 'lung'],
      ['caught', 'cut'],
    ],
    spellingPatterns: [
      {
        pattern: 'aw, au',
        examples: ['law', 'saw', 'draw', 'august'],
        note: 'Regular. aw at the end of a word almost always says this sound.',
        exceptions: ['awe', 'laugh'],
      },
      {
        pattern: 'al, all',
        examples: ['all', 'call', 'talk', 'walk'],
        note: 'Common. Some US speakers say /ɑː/ here.',
        exceptions: ['shall', 'salad', 'half', 'calm'],
      },
      {
        pattern: 'ough, augh',
        examples: ['thought', 'bought', 'ought', 'caught'],
        note: 'A small group of past-tense words.',
        exceptions: ['though', 'through', 'rough', 'laugh'],
      },
    ],
    contrastWith: 'ɑː',
    howTo: [
      'Open your mouth a little. Pull your tongue back and keep it mid-low.',
      'Round your lips into a loose circle.',
      'Hold the sound longer than a short vowel.',
    ],
    commonMistakes: [
      'Saying /oʊ/ with a slide, so "law" sounds like "low". Keep the vowel steady.',
      'Saying /ʌ/, so "dog" sounds like "dug". Round your lips.',
    ],
  },

  'ɑː': {
    exampleWords: [
      'hot', 'stop', 'box', 'doctor', 'watch', 'father', 'calm', 'palm', 'spa', 'clock', 'rock', 'lot', 'top', 'job', 'shop',
    ],
    minimalPairs: [
      ['sock', 'suck'],
      ['bomb', 'bum'],
      ['clock', 'cluck'],
      ['cod', 'cud'],
      ['rot', 'rut'],
      ['box', 'bucks'],
    ],
    spellingPatterns: [
      {
        pattern: 'a',
        examples: ['father', 'spa', 'pasta'],
        note: 'A small group of words with a long open a.',
        exceptions: ['cat', 'make', 'apple'],
      },
      {
        pattern: 'al, alm',
        examples: ['calm', 'palm', 'balm'],
        note: 'The l is silent in these words.',
        exceptions: ['walk', 'talk', 'half'],
      },
      {
        pattern: 'o',
        examples: ['hot', 'lot', 'top', 'stop', 'box', 'clock'],
        note: 'One o between consonants. US English says it as /ɑː/.',
        exceptions: ['love', 'son', 'go', 'women'],
      },
      {
        pattern: 'a after w or qu',
        examples: ['want', 'watch', 'swan', 'wasp'],
        note: 'The letter a says the same open sound after w.',
        exceptions: ['wag', 'wax', 'water'],
      },
    ],
    contrastWith: 'ʌ',
    howTo: [
      'Open your mouth wide, as for a doctor.',
      'Keep your lips relaxed and flat. Do not round them.',
      'Pull your tongue low and back in your mouth.',
      'Hold it longer than /ʌ/.',
    ],
    commonMistakes: [
      'Saying /ʌ/ (cup) for /ɑː/. Open your jaw wider.',
      'Saying /æ/ (cat) for /ɑː/, with the tongue too far forward. Pull it back.',
    ],
  },
};
