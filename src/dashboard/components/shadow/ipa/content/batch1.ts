// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
import type { PhonemeContent } from '../phonemes';

export const BATCH1_CONTENT: Record<string, PhonemeContent> = {
  'iː': {
    exampleWords: [
      'see', 'green', 'tree', 'beach', 'leaf', 'police', 'evening', 'eat', 'team', 'key',
      'people', 'field', 'piece', 'receive', 'machine', 'sea', 'need', 'speak', 'sleep',
      'reach', 'meet',
    ],
    minimalPairs: [
      ['sheep', 'ship'],
      ['leave', 'live'],
      ['seat', 'sit'],
      ['feet', 'fit'],
      ['heat', 'hit'],
      ['peak', 'pick'],
      ['wheel', 'will'],
      ['reach', 'rich'],
      ['cheap', 'chip'],
    ],
    spellingPatterns: [
      {
        pattern: 'ee',
        examples: ['green', 'see', 'tree', 'meet', 'need'],
        note: 'Very common and very reliable.',
        exceptions: ['been'],
      },
      {
        pattern: 'ea',
        examples: ['beach', 'leaf', 'team', 'speak', 'sea'],
        note: 'Very common, but ea has other sounds too.',
        exceptions: ['bread', 'head', 'great', 'break'],
      },
      {
        pattern: 'ie, ei',
        examples: ['piece', 'field', 'believe', 'receive'],
        note: 'Common. Remember: i before e, except after c.',
        exceptions: ['friend', 'their', 'height'],
      },
      {
        pattern: 'e_e',
        examples: ['these', 'complete', 'theme', 'scene'],
        note: 'Less common. Mostly in longer or borrowed words.',
        exceptions: ['there', 'where'],
      },
      {
        pattern: 'i, ey, eo, e (odd spellings)',
        examples: ['police', 'machine', 'key', 'people', 'evening'],
        note: 'Rare spellings. Learn each word one by one.',
        exceptions: ['give', 'money'],
      },
    ],
    contrastWith: 'ɪ',
    howTo: [
      'Spread your lips a little, like a small smile.',
      'Lift the front of your tongue high, close to the roof of your mouth.',
      'Keep the tongue tense and the sound steady. Do not let it slide.',
      'Hold the sound longer than /ɪ/. Say "seeeat", not "sit".',
    ],
    commonMistakes: [
      'Saying /iː/ as short /ɪ/, so "sheep" sounds like "ship". Hold the vowel longer and smile more.',
      'Dropping the final consonant, so "beach" sounds like "bea". Close the word with a clear /tʃ/.',
      'Letting the vowel glide into a second sound. Keep it pure and steady.',
    ],
  },

  'ɪ': {
    exampleWords: [
      'sit', 'give', 'fish', 'milk', 'women', 'busy', 'big', 'kid', 'win', 'build',
      'system', 'pretty', 'ship', 'think', 'quick', 'six', 'bit', 'english', 'him',
    ],
    minimalPairs: [
      ['ship', 'sheep'],
      ['live', 'leave'],
      ['sit', 'seat'],
      ['fit', 'feet'],
      ['hit', 'heat'],
      ['pick', 'peak'],
      ['will', 'wheel'],
      ['rich', 'reach'],
      ['chip', 'cheap'],
    ],
    spellingPatterns: [
      {
        pattern: 'i',
        examples: ['sit', 'milk', 'fish', 'big', 'kid'],
        note: 'The most common spelling. Short i in a closed syllable.',
        exceptions: ['find', 'mind', 'child'],
      },
      {
        pattern: 'y',
        examples: ['system', 'myth', 'symbol', 'gym', 'rhythm'],
        note: 'Often in words from Greek.',
        exceptions: ['my', 'type', 'cycle'],
      },
      {
        pattern: 'o (odd spelling)',
        examples: ['women'],
        note: 'Trap word. Women is /ˈwɪmɪn/, but woman is /ˈwʊmən/.',
        exceptions: ['woman', 'wolf'],
      },
      {
        pattern: 'u (odd spelling)',
        examples: ['busy', 'business'],
        note: 'Trap word. The u in busy sounds like short i.',
        exceptions: ['bus', 'butter'],
      },
      {
        pattern: 'ui (odd spelling)',
        examples: ['build', 'guilty', 'guitar'],
        note: 'Rare. The u is silent.',
        exceptions: ['fruit', 'juice', 'suit'],
      },
    ],
    contrastWith: 'iː',
    howTo: [
      'Relax your lips. Do not smile wide.',
      'Keep your tongue a little lower and further back than for /iː/.',
      'Say the sound short and quick, with a relaxed mouth.',
      'Say "sit" and "seat" one after the other. Feel how "sit" is shorter and looser.',
    ],
    commonMistakes: [
      'Using the long /iː/ for every word, so "ship" sounds like "sheep". Relax the lips and make the vowel short.',
      'Dropping the final consonant, so "sit" sounds like "si". End the word with a clear /t/.',
      'Reading the spelling instead of the sound. Women and busy both use /ɪ/ even though the spelling looks different.',
    ],
  },

  'uː': {
    exampleWords: [
      'too', 'food', 'moon', 'school', 'blue', 'group', 'soon', 'zoo', 'true', 'soup',
      'two', 'fruit', 'juice', 'move', 'cool', 'who', 'shoot', 'rule', 'new',
    ],
    minimalPairs: [
      ['pool', 'pull'],
      ['fool', 'full'],
      ['cooed', 'could'],
      ['stewed', 'stood'],
      ['kook', 'cook'],
      ['pooled', 'pulled'],
      ['wooed', 'wood'],
      ['shooed', 'should'],
    ],
    spellingPatterns: [
      {
        pattern: 'oo',
        examples: ['food', 'moon', 'school', 'zoo', 'soon'],
        note: 'The most common spelling for /uː/.',
        exceptions: ['book', 'good', 'blood', 'flood'],
      },
      {
        pattern: 'ue, ew',
        examples: ['blue', 'true', 'clue', 'grew', 'new'],
        note: 'Common at the end of a word.',
        exceptions: ['few', 'sew', 'guess'],
      },
      {
        pattern: 'u_e, ui',
        examples: ['rule', 'june', 'flute', 'juice', 'fruit'],
        note: 'Common after r, l, j and s.',
        exceptions: ['cute', 'use', 'build'],
      },
      {
        pattern: 'ou (odd spelling)',
        examples: ['soup', 'group', 'you', 'through'],
        note: 'Trap words. Soup and group have /uː/, not /aʊ/.',
        exceptions: ['could', 'would', 'should', 'country'],
      },
      {
        pattern: 'o, o_e, wo',
        examples: ['do', 'who', 'move', 'two', 'lose'],
        note: 'A short list of very common words. Learn them as a set.',
        exceptions: ['go', 'home', 'woman', 'wolf'],
      },
    ],
    contrastWith: 'ʊ',
    howTo: [
      'Round your lips tightly, like a small circle.',
      'Pull the back of your tongue up and back, toward the soft part of the roof.',
      'Keep the lips and tongue tense and steady.',
      'Hold the sound long. Say "foooood", not "foot".',
    ],
    commonMistakes: [
      'Saying /uː/ as short /ʊ/, so "pool" sounds like "pull". Round the lips more and hold the vowel longer.',
      'Not rounding the lips enough, so the vowel sounds flat. Look in a mirror and check for a small circle.',
      'Dropping the final consonant, so "food" sounds like "foo". Finish with a clear /d/.',
    ],
  },

  'ʊ': {
    exampleWords: [
      'book', 'look', 'good', 'pull', 'push', 'wolf', 'wood', 'cook', 'foot', 'bush',
      'should', 'full', 'woman', 'would', 'could', 'sugar', 'stood', 'wool',
    ],
    minimalPairs: [
      ['pull', 'pool'],
      ['full', 'fool'],
      ['could', 'cooed'],
      ['stood', 'stewed'],
      ['cook', 'kook'],
      ['pulled', 'pooled'],
      ['wood', 'wooed'],
      ['should', 'shooed'],
    ],
    spellingPatterns: [
      {
        pattern: 'oo',
        examples: ['book', 'look', 'cook', 'wood', 'foot'],
        note: 'Common, mostly before k, d or t.',
        exceptions: ['food', 'moon', 'school', 'blood'],
      },
      {
        pattern: 'u',
        examples: ['pull', 'push', 'full', 'bush', 'sugar'],
        note: 'A short list. Most words with u have a different sound.',
        exceptions: ['cut', 'bus', 'run', 'rule'],
      },
      {
        pattern: 'ou before ld',
        examples: ['should', 'would', 'could'],
        note: 'Only these three words. The l is silent.',
        exceptions: ['soup', 'group', 'you', 'country'],
      },
      {
        pattern: 'o after w',
        examples: ['wolf', 'woman'],
        note: 'Very few words. Watch the plural: women is /ɪ/.',
        exceptions: ['women', 'won', 'wonder'],
      },
    ],
    contrastWith: 'uː',
    howTo: [
      'Round your lips a little. Make a looser circle than for /uː/.',
      'Pull your tongue back, but keep it lower and more relaxed.',
      'Say the sound short and quick. Do not tense your mouth.',
      'Say "pull" and "pool" one after the other. "Pull" is shorter and looser.',
    ],
    commonMistakes: [
      'Using the long /uː/ for every word, so "pull" sounds like "pool". Relax the lips and make the vowel short.',
      'Saying "book" and "look" with a long vowel. Keep it short and end with a clear /k/.',
      'Dropping the final consonant, so "wood" sounds like "woo". Finish with a clear /d/.',
    ],
  },
};
