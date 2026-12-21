// A new model is loaded in a trial first. These helpers build the test audio
// and judge the result, so a broken or incompatible model is rejected before
// it replaces the working one.

const SAMPLE_RATE = 16_000;
const SECONDS = 1.6;

// Deterministic quiet noise: the same input every run, no recording needed.
export function makeCanaryAudio(): Float32Array {
  const samples = new Float32Array(Math.round(SAMPLE_RATE * SECONDS));
  let seed = 12345;
  for (let i = 0; i < samples.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    samples[i] = ((seed / 0xffffffff) * 2 - 1) * 0.05;
  }
  return samples;
}

const inUnit = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

// Returns null when the result has the expected shape, else the reason.
export function validateCanaryResult(result: unknown, expectedWords: number): string | null {
  if (typeof result !== 'object' || result === null) return 'The model returned no result.';
  const r = result as { prob?: unknown; words?: unknown };
  if (!inUnit(r.prob)) return 'The model returned an invalid sentence score.';
  if (!Array.isArray(r.words) || r.words.length !== expectedWords) {
    return 'The model returned a different number of words than expected.';
  }
  for (const word of r.words as { prob?: unknown; omitted?: unknown; phones?: unknown }[]) {
    if (!inUnit(word?.prob)) return 'The model returned an invalid word score.';
    if (!Array.isArray(word.phones)) return 'The model returned no sounds for a word.';
    if (word.phones.length === 0 && word.omitted !== true) return 'The model returned no sounds for a word.';
    for (const phone of word.phones as { ipa?: unknown; prob?: unknown }[]) {
      if (typeof phone?.ipa !== 'string' || phone.ipa === '' || !inUnit(phone.prob)) {
        return 'The model returned an invalid sound score.';
      }
    }
  }
  return null;
}
