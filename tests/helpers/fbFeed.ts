import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// jsdom test files see a page URL in import.meta.url, so resolve from the
// project root that vitest runs in.
export function fixture(name: string): string {
  return readFileSync(resolve(process.cwd(), 'tests/fixtures', name), 'utf8');
}

// The label word is drawn from a shared sprite elsewhere on the page. Its
// real content is not captured yet; <text> is the assumed shape.
export const SPRITE =
  '<svg id="fb-feed-sprite" style="position:absolute;width:0;height:0"><defs>' +
  '<symbol id="SvgWml2044"><text>Sponsored</text></symbol>' +
  '<symbol id="SvgWml1891"><text>Ad</text></symbol>' +
  '</defs></svg>';

export function feedHtml(...posts: string[]): string {
  return (
    '<div role="main"><div id="feed-list"><h3>Feed posts</h3>' +
    posts.map((p, i) => `<div class="post-wrap" id="wrap-${i}">${p}</div>`).join('') +
    '</div></div>'
  );
}
