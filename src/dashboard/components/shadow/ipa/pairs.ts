// Small pure helpers over minimal pairs.

export function findPairWord(pairs: readonly (readonly [string, string])[], word: string): string | null {
  const w = word.toLowerCase();
  for (const [a, b] of pairs) {
    if (a === w) return b;
    if (b === w) return a;
  }
  return null;
}
