// The Settings field `geminiApiKey` stays one string, so backups still move
// both ways between this extension and Learn Desk (the iPad app, which also
// holds several keys). Several keys live in that string, one per line. A
// comma or a space also splits, so a pasted list works. Real keys never
// contain whitespace or commas.

export function parseApiKeys(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const keys: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    if (part && !seen.has(part)) {
      seen.add(part);
      keys.push(part);
    }
  }
  return keys;
}

// Canonical stored form: one key per line, no duplicates.
export function formatApiKeys(raw: string | null | undefined): string {
  return parseApiKeys(raw).join('\n');
}

// FNV-1a. Names a key in the usage counters without storing the key itself;
// it is not a secret store.
export function hashApiKey(apiKey: string): string {
  const key = apiKey.trim();
  if (!key) return '';
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
