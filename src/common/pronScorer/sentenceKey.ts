// Lookup key for a sentence target. scripts/build-pron-targets.py builds the
// same key (" ".join(text.split()).lower()), so keep the two in step.
export function sentenceKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}
