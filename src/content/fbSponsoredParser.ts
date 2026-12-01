/**
 * Extract sponsored feed entries from Facebook GraphQL payloads.
 *
 * Facebook streams feed data as one JSON object per line, optionally behind a
 * `for (;;);` anti-JSON-hijacking prefix. Ad edges carry a non-null
 * `sponsored_data` on the story node and/or `category: "SPONSORED"` on the
 * edge. We only need the advertiser names (to match the rendered post header)
 * and node ids, so the walk is generic and does not depend on the exact path
 * Facebook uses this month.
 *
 * Imported only by the page-world tap (and tests): a second importer would
 * make Rollup split it into a shared chunk, and the tap must stay a single
 * classic script.
 */

export interface SponsoredExtract {
  actors: string[];
  ids: string[];
}

const MAX_WALK_NODES = 200_000;
const MAX_ACTORS_PER_AD = 3;

// Cheap pre-filter: most GraphQL traffic (comments, chat, notifications) has
// no ad data, and JSON.parse on it would be wasted work.
export function mightContainSponsored(text: string): boolean {
  return text.includes('sponsored_data') || text.includes('"SPONSORED"');
}

function isSponsoredNode(obj: Record<string, unknown>): boolean {
  const sd = obj.sponsored_data;
  if (sd !== undefined && sd !== null && sd !== false) return true;
  return obj.category === 'SPONSORED';
}

// Breadth-first so the story's own `actors` array (shallow, in the header
// sections) wins over actors nested deeper in shared or commented content.
function firstActorNames(root: unknown): string[] {
  const queue: unknown[] = [root];
  let visited = 0;
  while (queue.length > 0 && visited < 20_000) {
    const cur = queue.shift();
    visited++;
    if (!cur || typeof cur !== 'object') continue;
    if (Array.isArray(cur)) {
      for (const v of cur) queue.push(v);
      continue;
    }
    const obj = cur as Record<string, unknown>;
    const actors = obj.actors;
    if (Array.isArray(actors)) {
      const names: string[] = [];
      for (const a of actors) {
        const name = a && typeof a === 'object' ? (a as Record<string, unknown>).name : undefined;
        if (typeof name === 'string' && name.trim()) names.push(name.trim());
        if (names.length >= MAX_ACTORS_PER_AD) break;
      }
      if (names.length > 0) return names;
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === 'object') queue.push(v);
    }
  }
  return [];
}

function storyId(obj: Record<string, unknown>): string | null {
  if (typeof obj.id === 'string') return obj.id;
  const node = obj.node;
  if (node && typeof node === 'object' && typeof (node as Record<string, unknown>).id === 'string') {
    return (node as Record<string, unknown>).id as string;
  }
  return null;
}

export function extractFromJson(value: unknown, into: SponsoredExtract = { actors: [], ids: [] }): SponsoredExtract {
  const stack: unknown[] = [value];
  let visited = 0;
  while (stack.length > 0 && visited < MAX_WALK_NODES) {
    const cur = stack.pop();
    visited++;
    if (!cur || typeof cur !== 'object') continue;
    if (Array.isArray(cur)) {
      for (const v of cur) stack.push(v);
      continue;
    }
    const obj = cur as Record<string, unknown>;
    if (isSponsoredNode(obj)) {
      // The edge (category) and its node (sponsored_data) both match; the
      // edge is visited first, so do not descend and count the ad twice.
      for (const name of firstActorNames(obj)) {
        if (!into.actors.includes(name)) into.actors.push(name);
      }
      const id = storyId(obj);
      if (id && !into.ids.includes(id)) into.ids.push(id);
      continue;
    }
    for (const v of Object.values(obj)) {
      if (v && typeof v === 'object') stack.push(v);
    }
  }
  return into;
}

function stripHijackPrefix(line: string): string {
  return line.startsWith('for (;;);') ? line.slice('for (;;);'.length) : line;
}

/** Parse a multi-line GraphQL payload (or one complete line). */
export function extractSponsored(text: string, into: SponsoredExtract = { actors: [], ids: [] }): SponsoredExtract {
  if (!mightContainSponsored(text)) return into;
  for (const raw of text.split('\n')) {
    const line = stripHijackPrefix(raw.trim());
    if (!line || (line[0] !== '{' && line[0] !== '[')) continue;
    if (!mightContainSponsored(line)) continue;
    try {
      extractFromJson(JSON.parse(line), into);
    } catch {
      // Partial or non-JSON line: skip it, the next chunk carries the rest.
    }
  }
  return into;
}

/**
 * Incremental line splitter for streamed responses: feed it the growing
 * responseText and it parses only lines completed since the last call.
 */
export class StreamLineParser {
  private offset = 0;

  push(fullText: string, final: boolean, into: SponsoredExtract): void {
    if (fullText.length <= this.offset) return;
    const end = final ? fullText.length : fullText.lastIndexOf('\n') + 1;
    if (end <= this.offset) return;
    const chunk = fullText.slice(this.offset, end);
    this.offset = end;
    extractSponsored(chunk, into);
  }
}
