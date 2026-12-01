/**
 * Facebook network tap (page world, document_start).
 *
 * Reads, and never modifies, Facebook's GraphQL feed responses and the inline
 * data-sjs JSON of the first page, and tells the isolated-world blocker which
 * advertisers are in the feed. The feed data model changes far less often
 * than the rendered label markup, so this signal survives label redesigns.
 *
 * Every hook passes the original response through untouched and swallows its
 * own errors: a parser bug can lose the signal but can never break the feed.
 *
 * Registered from the background with chrome.scripting.registerContentScripts
 * (world: 'MAIN') because the crxjs loader needs chrome.runtime, which does
 * not exist in the page world. It must stay a single classic script, so it
 * imports only fbSponsoredParser (nothing else imports that module).
 */

import { extractSponsored, mightContainSponsored, StreamLineParser, type SponsoredExtract } from './fbSponsoredParser';

const TAP_SOURCE = 'scrolllearn-fb-tap';
const BLOCKER_SOURCE = 'scrolllearn-blocker';
const GRAPHQL_PATH = '/api/graphql';
const BUFFER_LIMIT = 100;
const MARK = '__scrolllearnFbTap';

interface TapGlobal {
  [MARK]?: boolean;
}

(() => {
  const g = window as unknown as TapGlobal;
  if (g[MARK]) return;
  g[MARK] = true;

  let enabled = true;
  // The isolated world loads after us (the crxjs loader imports it
  // asynchronously), so keep recent results and replay them on hello.
  const recentActors: string[] = [];
  const recentIds: string[] = [];

  function remember(list: string[], values: string[]) {
    for (const v of values) {
      if (list.includes(v)) continue;
      list.push(v);
      if (list.length > BUFFER_LIMIT) list.shift();
    }
  }

  function post(actors: string[], ids: string[]) {
    if (!enabled || (actors.length === 0 && ids.length === 0)) return;
    try {
      window.postMessage({ source: TAP_SOURCE, type: 'sponsored', actors, ids }, window.location.origin);
    } catch {
      // Structured clone or origin edge cases: drop this batch.
    }
  }

  function report(found: SponsoredExtract) {
    if (found.actors.length === 0 && found.ids.length === 0) return;
    remember(recentActors, found.actors);
    remember(recentIds, found.ids);
    post(found.actors, found.ids);
  }

  function isGraphqlUrl(url: unknown): boolean {
    try {
      const s = typeof url === 'string' ? url : url instanceof URL ? url.href : (url as Request)?.url;
      return typeof s === 'string' && s.includes(GRAPHQL_PATH);
    } catch {
      return false;
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data as { source?: string; type?: string; enabled?: boolean } | null;
    if (!data || data.source !== BLOCKER_SOURCE) return;
    if (data.type === 'tap-config') enabled = data.enabled !== false;
    if (data.type === 'tap-hello' || data.type === 'tap-config') post(recentActors.slice(), recentIds.slice());
  });

  // --- XMLHttpRequest -----------------------------------------------------
  try {
    const proto = XMLHttpRequest.prototype;
    const origOpen = proto.open;
    const origSend = proto.send;
    const urls = new WeakMap<XMLHttpRequest, string>();

    proto.open = function (this: XMLHttpRequest, ...args: unknown[]) {
      try {
        urls.set(this, String(args[1]));
      } catch {
        // ignore
      }
      return (origOpen as (...a: unknown[]) => void).apply(this, args);
    } as typeof proto.open;

    proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
      try {
        if (enabled && isGraphqlUrl(urls.get(this))) {
          const parser = new StreamLineParser();
          const read = (final: boolean) => {
            try {
              if (this.responseType !== '' && this.responseType !== 'text') return;
              const text = this.responseText;
              if (!text) return;
              const found: SponsoredExtract = { actors: [], ids: [] };
              parser.push(text, final, found);
              report(found);
            } catch {
              // responseText can throw for some response types; ignore.
            }
          };
          this.addEventListener('progress', () => read(false));
          this.addEventListener('load', () => read(true));
        }
      } catch {
        // never block the request
      }
      return origSend.call(this, body);
    };
  } catch {
    // XHR not patchable here
  }

  // --- fetch --------------------------------------------------------------
  try {
    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
        const promise = origFetch.apply(this, args);
        try {
          if (enabled && isGraphqlUrl(args[0])) {
            promise
              .then((res) => res.clone().text())
              .then((text) => report(extractSponsored(text)))
              .catch(() => {});
          }
        } catch {
          // ignore
        }
        return promise;
      } as typeof fetch;
    }
  } catch {
    // fetch not patchable here
  }

  // --- inline first-page data ----------------------------------------------
  const scanned = new WeakSet<Element>();
  function scanScript(el: Element) {
    if (!enabled || scanned.has(el)) return;
    scanned.add(el);
    const type = el.getAttribute('type');
    if (type !== 'application/json') return;
    const text = el.textContent || '';
    if (!mightContainSponsored(text)) return;
    try {
      report(extractSponsored(text.replace(/\n/g, ' ')));
    } catch {
      // ignore
    }
  }

  function scanAll(root: ParentNode) {
    for (const s of root.querySelectorAll('script[type="application/json"]')) scanScript(s);
  }

  try {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const el = node as Element;
          if (el.tagName === 'SCRIPT') scanScript(el);
          else if (el.firstElementChild) scanAll(el);
        }
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
    // Facebook's HTML stays in the document; stop watching once it has
    // streamed in, later feed pages arrive over GraphQL.
    window.addEventListener('load', () => {
      scanAll(document);
      setTimeout(() => observer.disconnect(), 10_000);
    }, { once: true });
  } catch {
    // ignore
  }
})();
