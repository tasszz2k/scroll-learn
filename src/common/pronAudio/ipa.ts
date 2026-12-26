// Pure IPA helpers for dictionary text. Dictionary US IPA drops length marks
// (/ʃip/ for sheep) and writes r-coloured vowels its own way, so we normalise
// one stress-free chunk at a time into the symbol set used by phonemes.ts.

const VOWEL_CHARS = 'aeiouɪʊəɑɔæʌɜɒɛɚɝ';
const NOT_BEFORE_VOWEL = `(?![${VOWEL_CHARS}])`;

// The lab symbol ids are also storage keys (progress, missed words, Learn Desk
// backups), so they stay. Only the screen shows the American spelling, in the
// style of the Cambridge English Dictionary (the first audio source).
const US_LABELS: Record<string, string> = {
  '\u025c\u02d0': '\u025d\u02d0',
  '\u026a\u0259': '\u026ar',
  'e\u0259': 'er',
  '\u028a\u0259': '\u028ar',
};

export function ipaLabel(symbol: string): string {
  return US_LABELS[symbol] ?? symbol;
}

// Screen text for a word, in Cambridge US style (/ˈdɑːktɚ/, /bed/, /tuː/).
// Sound matching uses normalizeIpa, which maps into the lab symbol ids.
export function displayIpa(raw: string): string {
  return normalize(raw, true);
}

// Normalise one chunk of IPA that has no stress marks in it.
export function normalizeIpa(raw: string): string {
  return normalize(raw, false);
}

function normalize(raw: string, screen: boolean): string {
  let s = raw.replace(/[/[\]()\u02cc.]/g, '').trim();

  // Consonants.
  s = s
    .replace(/g/g, '\u0261')
    .replace(/\u0279/g, 'r')
    .replace(/\u027e/g, 't')
    .replace(/\u026b/g, 'l')
    .replace(/t\u0361?\u0283/g, 't\u0283')
    .replace(/\u02a7/g, 't\u0283')
    .replace(/d\u0361?\u0292/g, 'd\u0292')
    .replace(/\u02a4/g, 'd\u0292');

  // Rhotic vowels (US). The r is part of the vowel only when no vowel follows.
  s = s.replace(/\u025b/g, 'e'); // ɛ -> e
  if (screen) {
    s = s.replace(/[\u025c\u025d]\u02d0?r?/g, '\u025d\u02d0'); // ɜː, ɜr -> ɝː
  } else {
    s = s
      .replace(/\u025d\u02d0?/g, '\u025c\u02d0') // ɝ -> ɜː
      .replace(new RegExp(`\u0259r${NOT_BEFORE_VOWEL}`, 'g'), '\u025a') // ər -> ɚ
      .replace(new RegExp(`\u026ar${NOT_BEFORE_VOWEL}`, 'g'), '\u026a\u0259') // ɪr -> ɪə
      .replace(new RegExp(`er${NOT_BEFORE_VOWEL}`, 'g'), 'e\u0259') // er -> eə
      .replace(new RegExp(`\u028ar${NOT_BEFORE_VOWEL}`, 'g'), '\u028a\u0259'); // ʊr -> ʊə
  }

  // Vowels written without a length mark or glide.
  s = s
    .replace(/\u0251(?!\u02d0)/g, '\u0251\u02d0')
    .replace(/\u0254(?![\u02d0\u026a])/g, '\u0254\u02d0')
    .replace(/\u025c(?!\u02d0)/g, '\u025c\u02d0')
    .replace(/o(?!\u028a)/g, 'o\u028a')
    .replace(/i(?![\u02d0])/g, (m, offset: number, whole: string) => {
      // A word-final /i/ after another vowel is the short happy/busy vowel.
      const isFinal = offset === whole.length - 1;
      const before = whole.slice(0, offset);
      const hasEarlierVowel = new RegExp(`[${VOWEL_CHARS}]`).test(before);
      // American dictionaries write that final vowel as plain /i/ on screen.
      if (isFinal && hasEarlierVowel) return screen ? m : '\u026a';
      return m + '\u02d0';
    })
    .replace(/u(?![\u02d0])/g, 'u\u02d0');

  return s;
}

export interface IpaToken {
  symbol: string;
  index: number;
  // True for every symbol after a primary stress mark. The first vowel with
  // this flag is the stressed vowel.
  stressed: boolean;
}

// Greedy longest match against the known symbols. Unknown marks are skipped.
export function ipaToSymbols(rawIpa: string, symbols: readonly string[]): IpaToken[] {
  const cleaned = rawIpa.replace(/[/[\]]/g, '').trim();
  const parts = cleaned.split('\u02c8');
  const sorted = [...symbols].sort((a, b) => b.length - a.length);
  const out: IpaToken[] = [];
  parts.forEach((part, partIdx) => {
    const norm = normalizeIpa(part);
    let i = 0;
    while (i < norm.length) {
      const hit = sorted.find((sym) => norm.startsWith(sym, i));
      if (hit) {
        out.push({ symbol: hit, index: out.length, stressed: partIdx > 0 });
        i += hit.length;
      } else {
        i += 1;
      }
    }
  });
  return out;
}

// The symbol a word is sorted by in the drill: the first vowel after the
// primary stress mark, else the first vowel. Null when no vowel maps.
export function pickDrillSymbol(
  rawIpa: string,
  allSymbols: readonly string[],
  vowelSymbols: readonly string[],
): string | null {
  const vowels = new Set(vowelSymbols);
  const tokens = ipaToSymbols(rawIpa, allSymbols).filter((t) => vowels.has(t.symbol));
  if (tokens.length === 0) return null;
  return (tokens.find((t) => t.stressed) ?? tokens[0]).symbol;
}
