// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
// The centring diphthongs /ɪə eə ʊə/ are RP symbols. In US English they are
// r-coloured vowels (/ɪr/, /er/, /ʊr/), so their words all end in a spoken r.
import type { PhonemeContent } from '../phonemes';

export const DIPHTHONGS_CONTENT: Record<string, PhonemeContent> = {
  'eɪ': {
    exampleWords: [
      'day', 'make', 'say', 'name', 'rain', 'play', 'late', 'eight', 'great', 'break', 'they', 'paper',
    ],
    minimalPairs: [
      ['late', 'let'],
      ['pain', 'pen'],
      ['wait', 'wet'],
      ['tale', 'tell'],
      ['main', 'men'],
      ['sale', 'sell'],
      ['gate', 'get'],
    ],
    spellingPatterns: [
      {
        pattern: 'a_e (magic e)',
        examples: ['make', 'name', 'late', 'cake', 'game'],
        note: 'The most common spelling. The silent e makes the a say its name.',
        exceptions: ['have', 'are', 'give'],
      },
      {
        pattern: 'ai',
        examples: ['rain', 'wait', 'pain', 'train', 'main'],
        note: 'Common in the middle of a word.',
        exceptions: ['said', 'again'],
      },
      {
        pattern: 'ay',
        examples: ['day', 'say', 'play', 'stay', 'way'],
        note: 'Common at the end of a word.',
        exceptions: ['says'],
      },
      {
        pattern: 'ei / eigh',
        examples: ['eight', 'weigh', 'neighbor', 'vein'],
        note: 'Less common. Often a silent gh.',
        exceptions: ['height', 'either'],
      },
      {
        pattern: 'ea / ey',
        examples: ['great', 'break', 'steak', 'they', 'grey'],
        note: 'A short list of words. Learn them one by one.',
        exceptions: ['key', 'eat'],
      },
    ],
    contrastWith: 'e',
    howTo: [
      'Start with the tongue mid-front, like the vowel in "bet", with the jaw a little open.',
      'Glide the tongue up and forward toward /ɪ/ as you speak.',
      'End with the jaw nearly closed and the lips slightly spread. Do not reach a full /i/.',
      'Make it long. The glide takes about as long as a long vowel.',
    ],
    commonMistakes: [
      'Saying a short flat /e/ ("let" for "late"). Keep the glide up to /ɪ/.',
      'Stopping the glide too early, so "day" sounds like "deh". Finish with the jaw closing.',
      'Sliding too far up to a strong /i/ ("dee"). End with a light /ɪ/.',
    ],
  },

  'aɪ': {
    exampleWords: [
      'my', 'time', 'like', 'nine', 'right', 'high', 'buy', 'price', 'eye', 'night', 'white', 'five',
    ],
    minimalPairs: [
      ['bite', 'bit'],
      ['kite', 'kit'],
      ['pine', 'pin'],
      ['fine', 'fin'],
      ['hide', 'hid'],
      ['ride', 'rid'],
      ['site', 'sit'],
    ],
    spellingPatterns: [
      {
        pattern: 'i_e (magic e)',
        examples: ['time', 'like', 'nine', 'price', 'five'],
        note: 'The most common spelling.',
        exceptions: ['give', 'live', 'machine'],
      },
      {
        pattern: 'igh',
        examples: ['high', 'night', 'right', 'light', 'sight'],
        note: 'The gh is silent.',
      },
      {
        pattern: 'y at the end',
        examples: ['my', 'try', 'why', 'fly', 'cry'],
        note: 'Common in short one-syllable words.',
        exceptions: ['happy', 'city'],
      },
      {
        pattern: 'ie / uy / eye',
        examples: ['tie', 'pie', 'buy', 'guy', 'eye'],
        note: 'A short list. Learn them as whole words.',
        exceptions: ['field', 'friend'],
      },
      {
        pattern: 'i before nd / ld',
        examples: ['find', 'kind', 'mind', 'child', 'wild'],
        note: 'A single i before two consonants is often long here.',
        exceptions: ['wind', 'mild'],
      },
    ],
    contrastWith: 'ɪ',
    howTo: [
      'Start with the mouth open wide and the tongue low and central, like the start of "father".',
      'Glide the tongue up and forward toward /ɪ/.',
      'End with the jaw nearly closed. The glide is smooth, not two separate sounds.',
      'Make the first part long and the end part short and light.',
    ],
    commonMistakes: [
      'Saying a short /ɪ/ ("bit" for "bite"). Start open and glide up.',
      'Cutting the glide, so "my" sounds like "ma". Close the jaw at the end.',
      'Saying "ah-ee" as two syllables. Link the two parts in one smooth move.',
    ],
  },

  'ɔɪ': {
    exampleWords: [
      'boy', 'toy', 'joy', 'oil', 'coin', 'voice', 'noise', 'enjoy', 'choice', 'point', 'avoid', 'employ',
    ],
    minimalPairs: [
      ['toy', 'toe'],
      ['boil', 'bowl'],
      ['coil', 'coal'],
      ['foil', 'foal'],
      ['soil', 'sole'],
      ['coin', 'cone'],
      ['loin', 'loan'],
    ],
    spellingPatterns: [
      {
        pattern: 'oy',
        examples: ['boy', 'toy', 'joy', 'enjoy', 'employ'],
        note: 'Used at the end of a word or syllable.',
      },
      {
        pattern: 'oi',
        examples: ['oil', 'coin', 'voice', 'noise', 'point'],
        note: 'Used in the middle of a word.',
        exceptions: ['choir', 'memoir'],
      },
    ],
    contrastWith: 'oʊ',
    howTo: [
      'Start with the lips rounded and the tongue low and back, like the vowel in "thought".',
      'Glide the tongue up and forward toward /ɪ/ while the lips relax.',
      'End with the jaw nearly closed and the lips spread.',
      'Hold the first part a little longer than the glide.',
    ],
    commonMistakes: [
      'Saying "oh" with no glide ("toe" for "toy"). Move the tongue forward and up.',
      'Making the start too close and tight, so it sounds like "oy" with a Vietnamese tone. Open the jaw first.',
      'Dropping the final /ɪ/ in words like "boy". Finish the glide.',
    ],
  },

  'aʊ': {
    exampleWords: [
      'now', 'how', 'out', 'house', 'down', 'town', 'brown', 'mouth', 'about', 'sound', 'cloud', 'round',
    ],
    minimalPairs: [
      ['now', 'no'],
      ['how', 'hoe'],
      ['loud', 'load'],
      ['bout', 'boat'],
      ['town', 'tone'],
      ['out', 'oat'],
    ],
    spellingPatterns: [
      {
        pattern: 'ou',
        examples: ['out', 'house', 'mouth', 'sound', 'about'],
        note: 'The most common spelling in the middle of a word.',
        exceptions: ['soup', 'you', 'could', 'country'],
      },
      {
        pattern: 'ow',
        examples: ['now', 'how', 'down', 'town', 'brown'],
        note: 'Common at the end of a word and before n or l.',
        exceptions: ['know', 'show', 'slow', 'snow'],
      },
      {
        pattern: 'ough (a few words)',
        examples: ['bough', 'plough'],
        note: 'Rare. Most ough words have other sounds.',
        exceptions: ['though', 'through', 'rough', 'cough'],
      },
    ],
    contrastWith: 'oʊ',
    howTo: [
      'Start with the mouth wide open and the tongue low, like the start of "father".',
      'Glide the tongue back and up while the lips round.',
      'End with the lips rounded and the jaw nearly closed, near /ʊ/.',
      'Make the first part long and the end part short.',
    ],
    commonMistakes: [
      'Ending with a full /oʊ/ ("no" for "now"). Start much more open.',
      'Starting too narrow, so it sounds like /ʌʊ/. Open the jaw wide first.',
      'Dropping the rounded end ("ow" becomes "ah"). Round the lips at the end.',
    ],
  },

  'oʊ': {
    exampleWords: [
      'go', 'no', 'home', 'know', 'so', 'boat', 'phone', 'road', 'open', 'only', 'show', 'coat',
    ],
    minimalPairs: [
      ['coat', 'cut'],
      ['boat', 'butt'],
      ['note', 'nut'],
      ['bone', 'bun'],
      ['goat', 'gut'],
      ['robe', 'rub'],
      ['tone', 'ton'],
    ],
    spellingPatterns: [
      {
        pattern: 'o_e (magic e)',
        examples: ['home', 'phone', 'note', 'bone', 'close'],
        note: 'The most common spelling.',
        exceptions: ['come', 'some', 'love', 'done', 'gone'],
      },
      {
        pattern: 'oa',
        examples: ['boat', 'road', 'coat', 'soap', 'goal'],
        note: 'Common in the middle of a word.',
        exceptions: ['broad', 'abroad'],
      },
      {
        pattern: 'o at the end',
        examples: ['go', 'no', 'so', 'hello', 'photo'],
        note: 'Common in short words.',
        exceptions: ['do', 'to', 'who'],
      },
      {
        pattern: 'ow',
        examples: ['know', 'show', 'slow', 'snow', 'own'],
        note: 'Do not confuse it with ow in "now".',
        exceptions: ['now', 'how', 'down', 'town'],
      },
      {
        pattern: 'o before ld / st / lt',
        examples: ['old', 'cold', 'most', 'post', 'colt'],
        note: 'A single o before two consonants is often long here.',
        exceptions: ['lost', 'cost', 'dolt'],
      },
    ],
    contrastWith: 'ʌ',
    howTo: [
      'Start with the tongue mid-back and the lips lightly rounded.',
      'Glide the tongue up and back toward /ʊ/ while the lips round more.',
      'End with small, tight rounded lips. Do not move the jaw sideways.',
      'Make it long. Keep the glide smooth.',
    ],
    commonMistakes: [
      'Saying a short pure /o/ ("go" like Vietnamese "gô"). Add the glide to /ʊ/.',
      'Starting too far back, like /ɔ/. Start in the mid-back, not low.',
      'Saying /ʌ/ ("cut" for "coat"). Round the lips and glide.',
    ],
  },

  'ɪə': {
    exampleWords: [
      'near', 'here', 'ear', 'beer', 'clear', 'year', 'hear', 'fear', 'dear', 'cheer', 'career', 'serious',
    ],
    minimalPairs: [
      ['beer', 'bear'],
      ['hear', 'hair'],
      ['fear', 'fair'],
      ['dear', 'dare'],
      ['peer', 'pair'],
      ['cheer', 'chair'],
      ['steer', 'stair'],
    ],
    spellingPatterns: [
      {
        pattern: 'ear',
        examples: ['near', 'hear', 'clear', 'year', 'fear'],
        note: 'The most common spelling for this sound.',
        exceptions: ['bear', 'wear', 'learn', 'heard'],
      },
      {
        pattern: 'eer',
        examples: ['beer', 'cheer', 'deer', 'steer', 'career'],
        note: 'Very regular. Almost every eer word has this sound.',
      },
      {
        pattern: 'ere / ier',
        examples: ['here', 'sphere', 'peer', 'pier', 'fierce'],
        note: 'A short list.',
        exceptions: ['there', 'where', 'were'],
      },
      {
        pattern: 'eri / eria in longer words',
        examples: ['serious', 'period', 'series', 'material'],
        note: 'The r is followed by a vowel, so the sound is /ɪr/ plus a new syllable.',
      },
    ],
    contrastWith: 'eə',
    howTo: [
      'In US English, say /ɪr/: the vowel /ɪ/ followed by a real r. The RP symbol /ɪə/ has no r.',
      'Start with the tongue high and forward, jaw slightly open, like "bit".',
      'Pull the tongue tip back (or bunch it) for the r. Do not touch the roof of the mouth.',
      'Keep the sound long and keep the r at the end.',
    ],
    commonMistakes: [
      'Dropping the r ("beer" like "bia"). US speakers pronounce the r.',
      'Using a long /iː/ with no r, so "near" sounds like "knee-uh". Use a short /ɪ/ plus r.',
      'Mixing it with /eə/ ("hear" and "hair" sound the same). Keep the vowel high and front.',
    ],
  },

  'eə': {
    exampleWords: [
      'air', 'care', 'hair', 'chair', 'share', 'there', 'where', 'fair', 'bear', 'wear', 'square', 'area', 'parent',
    ],
    minimalPairs: [
      ['bear', 'beer'],
      ['hair', 'hear'],
      ['fair', 'fear'],
      ['dare', 'dear'],
      ['pair', 'peer'],
      ['chair', 'cheer'],
      ['stair', 'steer'],
    ],
    spellingPatterns: [
      {
        pattern: 'air',
        examples: ['air', 'hair', 'chair', 'fair', 'pair'],
        note: 'Very regular. Every air word has this sound.',
      },
      {
        pattern: 'are',
        examples: ['care', 'share', 'square', 'rare', 'compare'],
        note: 'Very common.',
        exceptions: ['are'],
      },
      {
        pattern: 'ear',
        examples: ['bear', 'wear', 'pear', 'tear', 'swear'],
        note: 'A short list. Most ear words sound different.',
        exceptions: ['hear', 'near', 'learn', 'heart'],
      },
      {
        pattern: 'ere / eir',
        examples: ['there', 'where', 'their'],
        note: 'Very common function words.',
        exceptions: ['here', 'were'],
      },
      {
        pattern: 'ar before a vowel',
        examples: ['area', 'parent', 'various', 'vary'],
        note: 'US speakers say /er/ here.',
        exceptions: ['carry', 'marry'],
      },
    ],
    contrastWith: 'ɪə',
    howTo: [
      'In US English, say /er/: the vowel /ɛ/ followed by a real r. The RP symbol /eə/ has no r.',
      'Start with the tongue mid-front and the jaw half open, like "bed".',
      'Pull the tongue tip back (or bunch it) for the r while you keep the jaw steady.',
      'Keep the sound long and keep the r at the end.',
    ],
    commonMistakes: [
      'Dropping the r ("hair" like "heh"). US speakers pronounce the r.',
      'Using the vowel of "bat" /æ/ ("care" like "cat" plus r). Keep the tongue mid, not low.',
      'Saying /eɪ/ with a glide ("hay-r"). Hold one steady vowel, then the r.',
    ],
  },

  'ʊə': {
    exampleWords: [
      'tour', 'sure', 'poor', 'pure', 'cure', 'during', 'secure', 'mature', 'jury', 'endure', 'curious', 'europe',
    ],
    minimalPairs: [
      ['boor', 'bear'],
      ['poor', 'pair'],
      ['sure', 'share'],
      ['moor', 'mare'],
      ['lure', 'lair'],
    ],
    spellingPatterns: [
      {
        pattern: 'ure',
        examples: ['pure', 'cure', 'secure', 'mature', 'endure'],
        note: 'The most common spelling in careful speech. After c or p it often has a y glide, as in "cure".',
        exceptions: ['sure', 'measure', 'picture'],
      },
      {
        pattern: 'our / oor',
        examples: ['tour', 'poor', 'moor'],
        note: 'A short list. Many US speakers say /ɔr/ here, so "poor" can sound like "pour".',
        exceptions: ['pour', 'door', 'floor', 'four'],
      },
      {
        pattern: 'ur before a vowel',
        examples: ['during', 'jury', 'curious', 'fury', 'europe'],
        note: 'The r starts the next syllable.',
        exceptions: ['curry', 'hurry'],
      },
    ],
    contrastWith: 'eə',
    howTo: [
      'In US English, say /ʊr/: the vowel /ʊ/ followed by a real r. The RP symbol /ʊə/ has no r.',
      'Start with the lips rounded and relaxed and the tongue high and back, like "book".',
      'Pull the tongue tip back for the r. Keep the lips a little rounded.',
      'Keep it short and tense. Many US speakers say /ɔr/ in tour, poor and sure, and that is common.',
    ],
    commonMistakes: [
      'Dropping the r ("tour" like "too-uh"). US speakers pronounce the r.',
      'Using a long /uː/ ("pure" like "poo-ur"). Use the short /ʊ/ vowel.',
      'Saying /ɔr/ in "pure" and "cure". Words with a y glide keep /ʊr/.',
    ],
  },
};
