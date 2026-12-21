// Researched by agent, needs user review. US (General American) only.
// Keys must match `symbol` in ../phonemes.ts exactly.
import type { PhonemeContent } from '../phonemes';

export const FRICATIVES_AFFRICATES_CONTENT: Record<string, PhonemeContent> = {
  'f': {
    exampleWords: ['five', 'face', 'fish', 'food', 'life', 'after', 'coffee', 'off', 'laugh', 'enough', 'phone'],
    minimalPairs: [
      ['fan', 'pan'],
      ['fine', 'pine'],
      ['fast', 'past'],
      ['fair', 'pair'],
      ['feel', 'peel'],
    ],
    spellingPatterns: [
      { pattern: 'f', examples: ['five', 'fish', 'face', 'after', 'life'], note: 'The most common spelling.' },
      { pattern: 'ff', examples: ['coffee', 'off', 'office', 'staff'], note: 'Double f keeps the same sound.' },
      { pattern: 'ph', examples: ['phone', 'photo', 'phrase', 'elephant'], note: 'Often in words from Greek.' },
      { pattern: 'gh', examples: ['laugh', 'enough', 'tough', 'rough'], note: 'Only at the end of a few words.', exceptions: ['though', 'through', 'night', 'high'] },
    ],
    contrastWith: 'p',
    howTo: [
      'Put your top teeth on your bottom lip.',
      'Blow air out between the teeth and the lip.',
      'Keep your voice off. Your throat does not buzz.',
      'Do not close your lips. The air must flow, not pop.',
    ],
    commonMistakes: [
      'Using both lips and making a p sound, so fan sounds like pan.',
      'Dropping the final f in words like life, laugh, enough.',
      'Reading ph or gh as p or g. They say f in phone and laugh.',
    ],
  },

  'v': {
    exampleWords: ['very', 'give', 'love', 'view', 'voice', 'vote', 'never', 'over', 'seven', 'river', 'move'],
    minimalPairs: [
      ['vest', 'best'],
      ['very', 'berry'],
      ['van', 'ban'],
      ['vote', 'boat'],
      ['vet', 'bet'],
    ],
    spellingPatterns: [
      { pattern: 'v', examples: ['very', 'view', 'voice', 'seven', 'river', 'never'], note: 'The usual spelling.' },
      { pattern: 've (word end)', examples: ['give', 'love', 'move', 'five'], note: 'English words do not end in v, so a silent e follows it.' },
    ],
    contrastWith: 'b',
    howTo: [
      'Put your top teeth on your bottom lip, like for f.',
      'Turn your voice on. Your lip and throat should buzz.',
      'Let the air flow. Do not close your lips.',
    ],
    commonMistakes: [
      'Using both lips and saying b, so very sounds like berry.',
      'Saying w for v, so vine sounds like wine.',
      'Making v without voice, so it sounds like f.',
    ],
  },

  'θ': {
    exampleWords: ['think', 'thing', 'three', 'thank', 'month', 'both', 'bath', 'mouth', 'math', 'health', 'tooth', 'theme'],
    minimalPairs: [
      ['think', 'sink'],
      ['thick', 'sick'],
      ['thin', 'sin'],
      ['theme', 'seem'],
      ['path', 'pass'],
    ],
    spellingPatterns: [
      { pattern: 'th (word start)', examples: ['think', 'thing', 'three', 'thank', 'theme'], note: 'Content words usually use the voiceless sound.', exceptions: ['the', 'this', 'that', 'they', 'then'] },
      { pattern: 'th (middle or end)', examples: ['month', 'both', 'bath', 'mouth', 'tooth', 'health', 'birthday'], note: 'Most words ending in th use the voiceless sound.', exceptions: ['mother', 'brother', 'weather'] },
    ],
    contrastWith: 's',
    howTo: [
      'Put the tip of your tongue between your teeth.',
      'Push air out over the tongue. It makes a soft hiss.',
      'Keep your voice off. Your throat does not buzz.',
      'Pull your tongue back after the sound.',
    ],
    commonMistakes: [
      'Saying s or t, so think sounds like sink or tink.',
      'Hiding the tongue behind the teeth, so the sound is too sharp.',
      'Dropping the final th in month, both, bath.',
    ],
  },

  'ð': {
    exampleWords: ['the', 'this', 'that', 'they', 'them', 'mother', 'brother', 'other', 'weather', 'these', 'those', 'then', 'there', 'breathe'],
    minimalPairs: [
      ['they', 'day'],
      ['then', 'den'],
      ['those', 'doze'],
      ['there', 'dare'],
      ['though', 'dough'],
      ['breathe', 'breed'],
    ],
    spellingPatterns: [
      { pattern: 'th (small words)', examples: ['the', 'this', 'that', 'they', 'them', 'these', 'those', 'then', 'there'], note: 'Small function words start with the voiced sound.', exceptions: ['thing', 'think', 'thank'] },
      { pattern: 'th (middle)', examples: ['mother', 'brother', 'other', 'weather'], note: 'Between two vowels, th is usually voiced.' },
      { pattern: 'the (word end)', examples: ['breathe', 'bathe', 'smooth'], note: 'Silent e often shows the voiced sound. Compare the noun breath with the verb breathe.', exceptions: ['bath', 'mouth'] },
    ],
    contrastWith: 'd',
    howTo: [
      'Put the tip of your tongue between your teeth, like for th in think.',
      'Turn your voice on. Feel the buzz on your tongue.',
      'Let the air flow past the tongue. Do not stop it.',
    ],
    commonMistakes: [
      'Saying d, so they sounds like day. Vietnamese learners do this often.',
      'Saying z, so then sounds like zen.',
      'Making the sound without voice, so it sounds like th in think.',
    ],
  },

  's': {
    exampleWords: ['see', 'say', 'sit', 'sun', 'city', 'class', 'miss', 'bus', 'glass', 'seven', 'face', 'price'],
    minimalPairs: [
      ['sea', 'she'],
      ['sip', 'ship'],
      ['sock', 'shock'],
      ['save', 'shave'],
      ['sell', 'shell'],
      ['seat', 'sheet'],
    ],
    spellingPatterns: [
      { pattern: 's', examples: ['see', 'say', 'sit', 'sun', 'seven'], note: 'The most common spelling at the start of a word.' },
      { pattern: 'ss', examples: ['miss', 'class', 'glass', 'dress'], note: 'Double s at the end of a word is still /s/.' },
      { pattern: 'c before e, i, y', examples: ['city', 'face', 'ice', 'price', 'peace'], note: 'Soft c says s.', exceptions: ['cat', 'cold', 'cup'] },
    ],
    contrastWith: 'ʃ',
    howTo: [
      'Put your tongue tip close to the ridge behind your top teeth. Do not touch it.',
      'Keep your teeth almost closed and your lips relaxed.',
      'Push air through a narrow gap. It makes a sharp hiss.',
      'Keep your voice off.',
    ],
    commonMistakes: [
      'Dropping the final s, so bus, class, miss lose their ending. Say the s clearly.',
      'Saying sh by pulling the tongue back, so sea sounds like she.',
      'Saying th by pushing the tongue forward, so sink sounds like think.',
    ],
  },

  'z': {
    exampleWords: ['zoo', 'zero', 'zip', 'easy', 'busy', 'music', 'please', 'rose', 'size', 'buzz', 'lazy', 'noise'],
    minimalPairs: [
      ['zoo', 'sue'],
      ['zip', 'sip'],
      ['rise', 'rice'],
      ['prize', 'price'],
      ['peas', 'peace'],
      ['eyes', 'ice'],
    ],
    spellingPatterns: [
      { pattern: 'z', examples: ['zoo', 'zero', 'zip', 'lazy', 'size'], note: 'The clearest spelling, but it is not the most common one.' },
      { pattern: 's between vowels or at the end', examples: ['easy', 'busy', 'music', 'please', 'rose', 'noise'], note: 'Many words spelled with s use /z/.', exceptions: ['city', 'face', 'bus', 'miss'] },
      { pattern: 'plural -s after a voiced sound', examples: ['eyes', 'peas', 'dogs', 'beds'], note: 'After a voiced sound, the plural ending says z, not s.' },
    ],
    contrastWith: 's',
    howTo: [
      'Make the same mouth shape as for s.',
      'Turn your voice on. Feel the buzz in your throat and on your tongue.',
      'Keep the air flowing as a steady buzz.',
    ],
    commonMistakes: [
      'Saying s, so rise sounds like rice. Put a hand on your throat and feel the buzz.',
      'Dropping the final z or s in plurals, such as eyes, peas, dogs.',
      'Reading the plural -s as s after voiced sounds. It should be z.',
    ],
  },

  'ʃ': {
    exampleWords: ['she', 'shoe', 'show', 'shop', 'ship', 'fish', 'wash', 'push', 'nation', 'machine', 'special', 'sure'],
    minimalPairs: [
      ['ship', 'chip'],
      ['shop', 'chop'],
      ['shoe', 'chew'],
      ['sheep', 'cheap'],
      ['share', 'chair'],
      ['wish', 'witch'],
      ['cash', 'catch'],
      ['wash', 'watch'],
    ],
    spellingPatterns: [
      { pattern: 'sh', examples: ['she', 'shoe', 'shop', 'fish', 'wash', 'push'], note: 'The main spelling, at any place in a word.' },
      { pattern: 'ti', examples: ['nation', 'station', 'action', 'patient'], note: 'Before a vowel, as in -tion.', exceptions: ['question'] },
      { pattern: 'ci', examples: ['special', 'social', 'official'], note: 'Before a vowel, as in -cial.' },
      { pattern: 'ch (French loan words)', examples: ['machine', 'chef', 'brochure'], note: 'Loan words from French keep the sh sound.' },
      { pattern: 's, su', examples: ['sure', 'sugar'], note: 'Only a few common words.' },
    ],
    contrastWith: 'tʃ',
    howTo: [
      'Pull your tongue back a little from the s position.',
      'Round your lips a little.',
      'Push air through a wide gap. Make a long, soft hush.',
      'Keep your voice off. Do not stop the air.',
    ],
    commonMistakes: [
      'Saying s, so she sounds like sea. Pull the tongue back and round the lips.',
      'Saying ch by stopping the air first, so ship sounds like chip.',
      'Dropping the final sh in fish, wash, push.',
    ],
  },

  'ʒ': {
    exampleWords: ['vision', 'usual', 'television', 'measure', 'pleasure', 'treasure', 'casual', 'leisure', 'genre', 'division', 'decision'],
    minimalPairs: [
      ['pleasure', 'pledger'],
      ['ledger', 'leisure'],
      ['beige', 'badge'],
      ['measure', 'major'],
    ],
    spellingPatterns: [
      { pattern: 'si', examples: ['vision', 'television', 'decision', 'confusion'], note: 'Before a vowel, as in -sion after a vowel.' },
      { pattern: 'su', examples: ['usual', 'casual', 'measure', 'pleasure', 'treasure'], note: 'Before a vowel or r sound.' },
      { pattern: 'g, ge (French loan words)', examples: ['genre', 'beige', 'rouge', 'mirage'], note: 'French loans end in the zh sound. Some speakers say dzh in a few of them.' },
    ],
    contrastWith: 'dʒ',
    howTo: [
      'Make the same mouth shape as for sh.',
      'Turn your voice on. Feel the buzz in your throat.',
      'Keep the air flowing. Do not stop it like in j.',
    ],
    commonMistakes: [
      'Saying j, so vision sounds like vijun. Keep the air flowing.',
      'Saying sh without voice, so measure sounds like meshur.',
      'Saying z, so usual sounds like uzual.',
    ],
  },

  'h': {
    exampleWords: ['he', 'how', 'who', 'home', 'hand', 'hot', 'happy', 'behind', 'ahead', 'hello', 'head', 'hear'],
    minimalPairs: [
      ['hat', 'fat'],
      ['hit', 'fit'],
      ['hall', 'fall'],
      ['heel', 'feel'],
      ['hair', 'fair'],
      ['hear', 'fear'],
    ],
    spellingPatterns: [
      { pattern: 'h', examples: ['he', 'how', 'home', 'hand', 'hot', 'happy'], note: 'At the start of most words. A few words start with a silent h: do not say it in hour, honest, honor or heir.', exceptions: ['hour', 'honest', 'honor', 'heir'] },
      { pattern: 'h in the middle', examples: ['behind', 'ahead', 'hello'], note: 'Say it at the start of the stressed or later syllable.' },
      { pattern: 'wh before o', examples: ['who', 'whole', 'whom', 'whose'], note: 'The w is silent. Only the h is heard.' },
    ],
    contrastWith: 'f',
    howTo: [
      'Open your mouth in the shape of the next vowel.',
      'Breathe out softly, like fogging a mirror.',
      'Keep your lips and tongue relaxed. Do not touch your teeth.',
    ],
    commonMistakes: [
      'Dropping the h, so hair sounds like air and hear sounds like ear.',
      'Making it too hard and scratchy, like a k or a Vietnamese kh.',
      'Saying h in silent-h words such as hour and honest.',
    ],
  },

  'tʃ': {
    exampleWords: ['chair', 'cheese', 'child', 'teacher', 'lunch', 'much', 'church', 'watch', 'catch', 'nature', 'picture', 'rich'],
    minimalPairs: [
      ['chunk', 'junk'],
      ['choke', 'joke'],
      ['chin', 'gin'],
      ['rich', 'ridge'],
      ['batch', 'badge'],
      ['cheap', 'jeep'],
    ],
    spellingPatterns: [
      { pattern: 'ch', examples: ['chair', 'cheese', 'child', 'church', 'teacher', 'lunch'], note: 'The main spelling.', exceptions: ['school', 'machine', 'chorus'] },
      { pattern: 'tch', examples: ['watch', 'catch', 'batch', 'match'], note: 'Used after a short vowel at the end of a word.' },
      { pattern: 'tu', examples: ['nature', 'picture', 'future', 'culture'], note: 'Before an unstressed vowel, t and u make ch.' },
    ],
    contrastWith: 'dʒ',
    howTo: [
      'Start with your tongue on the ridge behind your top teeth, as for t.',
      'Stop the air for a moment. Then release it as sh.',
      'Round your lips a little. Keep your voice off.',
      'Make it one quick sound: t plus sh.',
    ],
    commonMistakes: [
      'Saying j, so cheap sounds like jeep. Keep the voice off.',
      'Saying sh without the stop, so chair sounds like share.',
      'Saying t or c at the end of a word, so much, rich, watch lose the sound.',
    ],
  },

  'dʒ': {
    exampleWords: ['job', 'just', 'jump', 'age', 'gym', 'join', 'judge', 'large', 'edge', 'bridge', 'magic', 'major', 'giant', 'enjoy', 'orange'],
    minimalPairs: [
      ['junk', 'chunk'],
      ['joke', 'choke'],
      ['gin', 'chin'],
      ['ridge', 'rich'],
      ['badge', 'batch'],
      ['jeep', 'cheap'],
    ],
    spellingPatterns: [
      { pattern: 'j', examples: ['job', 'just', 'jump', 'join', 'judge'], note: 'The most common spelling at the start of a word.' },
      { pattern: 'g before e, i, y', examples: ['age', 'gym', 'giant', 'magic', 'large'], note: 'Soft g says j.', exceptions: ['give', 'get', 'girl', 'gift'] },
      { pattern: 'dge', examples: ['judge', 'bridge', 'edge', 'badge'], note: 'Used after a short vowel at the end of a word.' },
    ],
    contrastWith: 'tʃ',
    howTo: [
      'Start with your tongue on the ridge behind your top teeth, as for d.',
      'Stop the air for a moment. Then release it as zh.',
      'Turn your voice on. Feel the buzz in your throat.',
      'Make it one quick sound: d plus zh.',
    ],
    commonMistakes: [
      'Saying ch without voice, so jeep sounds like cheap. Feel your throat buzz.',
      'Saying y or z at the start, so job sounds like yob or zob.',
      'Dropping the final j in words such as age, large, bridge.',
    ],
  },
};
