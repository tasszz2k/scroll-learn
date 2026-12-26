// Hand-ordered learning path over the 48 sounds. Each symbol appears once as
// a 'sound' node. 'pair' nodes sit after two contrasting sounds and open the
// minimal-pair drill for them.

export type PathNode =
  | { kind: 'sound'; symbol: string; section: string }
  | { kind: 'pair'; a: string; b: string; section: string };

export interface PathSection {
  id: string;
  label: string;
}

export const PATH_SECTIONS: PathSection[] = [
  { id: 'vowels', label: 'Vowels' },
  { id: 'diphthongs', label: 'Diphthongs' },
  { id: 'stops', label: 'Stops' },
  { id: 'fricatives', label: 'Fricatives and affricates' },
  { id: 'nasals-approx', label: 'Nasals and approximants' },
];

const s = (symbol: string, section: string): PathNode => ({ kind: 'sound', symbol, section });
const p = (a: string, b: string, section: string): PathNode => ({ kind: 'pair', a, b, section });

export const PATH: PathNode[] = [
  s('iː', 'vowels'), s('ɪ', 'vowels'), p('iː', 'ɪ', 'vowels'),
  s('e', 'vowels'), s('æ', 'vowels'), s('ʌ', 'vowels'), s('ɑː', 'vowels'), s('ɑːr', 'vowels'),
  s('ɔː', 'vowels'), s('ɔːr', 'vowels'), s('ɜː', 'vowels'), s('ə', 'vowels'), s('ɚ', 'vowels'), p('ə', 'ɚ', 'vowels'),
  s('uː', 'vowels'), s('ʊ', 'vowels'), p('uː', 'ʊ', 'vowels'),

  s('eɪ', 'diphthongs'), s('aɪ', 'diphthongs'), s('ɔɪ', 'diphthongs'), s('aʊ', 'diphthongs'),
  s('oʊ', 'diphthongs'), s('ɪə', 'diphthongs'), s('eə', 'diphthongs'), s('ʊə', 'diphthongs'),

  s('p', 'stops'), s('b', 'stops'), p('p', 'b', 'stops'),
  s('t', 'stops'), s('d', 'stops'), p('t', 'd', 'stops'),
  s('t̬', 'stops'), s('ʔ', 'stops'),
  s('k', 'stops'), s('ɡ', 'stops'), p('k', 'ɡ', 'stops'),

  s('f', 'fricatives'), s('v', 'fricatives'), p('f', 'v', 'fricatives'),
  s('θ', 'fricatives'), s('ð', 'fricatives'), p('θ', 'ð', 'fricatives'),
  s('s', 'fricatives'), s('z', 'fricatives'), p('s', 'z', 'fricatives'),
  s('ʃ', 'fricatives'), s('ʒ', 'fricatives'), p('ʃ', 'ʒ', 'fricatives'),
  s('h', 'fricatives'),
  s('tʃ', 'fricatives'), s('dʒ', 'fricatives'), p('tʃ', 'dʒ', 'fricatives'),

  s('m', 'nasals-approx'), s('n', 'nasals-approx'), s('ŋ', 'nasals-approx'),
  s('l', 'nasals-approx'), s('r', 'nasals-approx'), p('l', 'r', 'nasals-approx'),
  s('j', 'nasals-approx'), s('w', 'nasals-approx'),
];

export function nodeKey(n: PathNode): string {
  return n.kind === 'sound' ? n.symbol : `${n.a}-${n.b}`;
}
