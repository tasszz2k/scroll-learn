// URL builders for human-recorded word audio.
//
// These are undocumented, public dictionary media paths. We never bundle or
// redistribute the files: they are fetched on demand for personal study and
// cached locally. If a source changes its layout, fix it here and nowhere
// else. Cambridge has no URL builder: it blocks extension requests, so its
// clips only come from the capture in cambridge.ts.

export type AudioSourceId = 'cambridge' | 'mw' | 'oxford' | 'google-us' | 'opendict';

export const SOURCE_LABELS: Record<AudioSourceId | 'tts', string> = {
  cambridge: 'Cambridge (US)',
  mw: 'Merriam-Webster (US)',
  oxford: 'Oxford (US)',
  'google-us': 'Google (US)',
  opendict: 'Open Dictionary (US)',
  tts: 'Browser voice',
};

export const DEFAULT_SOURCE_ORDER: AudioSourceId[] = ['cambridge', 'mw', 'oxford', 'google-us', 'opendict'];

const WORD_RE = /^[a-z]+$/;

export function normalizeWord(word: string): string {
  return word.trim().toLowerCase();
}

// Oxford layout: /{c1}/{first 3, padded with _}/{first 5, padded with _}/{word}__us_1.mp3
export function oxfordUrl(rawWord: string): string | null {
  const word = normalizeWord(rawWord);
  if (!WORD_RE.test(word)) return null;
  const pad = (n: number) => word.slice(0, n).padEnd(n, '_');
  return (
    `https://www.oxfordlearnersdictionaries.com/media/english/us_pron/` +
    `${word[0]}/${pad(3)}/${pad(5)}/${word}__us_1.mp3`
  );
}

// Merriam-Webster keeps clips in a folder named after the file prefix.
export function mwAudioUrl(file: string): string {
  const name = file.trim().toLowerCase();
  let dir = name.charAt(0);
  if (name.startsWith('bix')) dir = 'bix';
  else if (name.startsWith('gg')) dir = 'gg';
  else if (!/^[a-z]/.test(dir)) dir = 'number';
  return `https://media.merriam-webster.com/audio/prons/en/us/mp3/${dir}/${encodeURIComponent(name)}.mp3`;
}

export function googleUrl(rawWord: string): string | null {
  const word = normalizeWord(rawWord);
  if (!/^[a-z'-]+$/.test(word)) return null;
  return `https://ssl.gstatic.com/dictionary/static/sounds/20200429/${encodeURIComponent(word)}--_us_1.mp3`;
}

export function freeDictionaryUrl(rawWord: string): string | null {
  const word = normalizeWord(rawWord);
  if (!/^[a-z'-]+$/.test(word)) return null;
  return `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`;
}

// US recordings first, anything else last.
export function sortCommonsUrls(urls: string[]): string[] {
  const rank = (u: string) => (/-us\.(mp3|ogg|wav)/i.test(u) ? 0 : /-(uk|gb)\./i.test(u) ? 2 : 1);
  return [...new Set(urls)].sort((a, b) => rank(a) - rank(b));
}
