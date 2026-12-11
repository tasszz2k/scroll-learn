// Turns a tab URL into the key that focus check-in stores. Only the domain is
// kept, never the path: paths can hold private data such as search queries.
// Page titles go through the redaction rules in titles.ts.

export const BROWSER_DOMAIN = 'browser';
export const LOCAL_FILES_DOMAIN = 'local files';

function stripHostPrefix(host: string): string {
  return host.replace(/^(www\d*|m)\./, '');
}

export function domainFromUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  switch (parsed.protocol) {
    case 'http:':
    case 'https:': {
      const host = stripHostPrefix(parsed.hostname.toLowerCase().replace(/\.$/, ''));
      return host || null;
    }
    case 'file:':
      return LOCAL_FILES_DOMAIN;
    default:
      // New tab, settings, extension pages, about:blank and similar.
      return BROWSER_DOMAIN;
  }
}

// Cleans what a user types in the category editor: "https://www.YouTube.com/x"
// and "youtube.com" both become "youtube.com". Returns null for input that
// cannot be a domain.
export function normalizeDomainInput(input: string): string | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;
  if (raw === BROWSER_DOMAIN || raw === LOCAL_FILES_DOMAIN) return raw;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    return null;
  }
  host = stripHostPrefix(host.replace(/\.$/, ''));
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) && host !== 'localhost') return null;
  return host;
}
