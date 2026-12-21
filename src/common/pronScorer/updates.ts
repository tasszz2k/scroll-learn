// Lookups for the client-side "check for update" button. Pure apart from the
// injected fetch, so they are unit tested without a network.

export const SPACE_API_URL = 'https://huggingface.co/api/spaces/kimitonatsu/pronunciada';
export const NPM_LATEST_URL = 'https://registry.npmjs.org/pronunciada/latest';

type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const TIMEOUT_MS = 10_000;

function timeoutSignal(): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
}

export async function fetchLatestRevision(fetchFn: FetchLike = fetch as unknown as FetchLike): Promise<string> {
  const res = await fetchFn(SPACE_API_URL, { signal: timeoutSignal() });
  if (!res.ok) throw new Error(`Could not read the latest model revision (HTTP ${res.status}).`);
  const body = (await res.json()) as { sha?: unknown };
  if (typeof body.sha !== 'string' || !/^[0-9a-f]{40}$/.test(body.sha)) {
    throw new Error('The model host answered with an unexpected revision.');
  }
  return body.sha;
}

// Informational only: a failed lookup must never block a model update.
export async function fetchLatestEngineVersion(
  fetchFn: FetchLike = fetch as unknown as FetchLike,
): Promise<string | null> {
  try {
    const res = await fetchFn(NPM_LATEST_URL, { signal: timeoutSignal() });
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: unknown };
    return typeof body.version === 'string' && /^\d+\.\d+\.\d+$/.test(body.version) ? body.version : null;
  } catch {
    return null;
  }
}

// The wasm engine ships inside the extension, so a model is only safe to load
// when the published engine has the same major.minor as the bundled one.
export function engineCompatible(bundled: string, latest: string): boolean {
  const a = bundled.split('.');
  const b = latest.split('.');
  return a[0] === b[0] && a[1] === b[1];
}

// True only when `latest` is a higher version than `bundled`. Used for patch
// releases, which `engineCompatible` accepts but the user may still want to know.
export function isNewerVersion(bundled: string, latest: string): boolean {
  const a = bundled.split('.').map(Number);
  const b = latest.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((b[i] ?? 0) !== (a[i] ?? 0)) return (b[i] ?? 0) > (a[i] ?? 0);
  }
  return false;
}

export const RELEASES_URL = 'https://github.com/moglearn/pronunciada/releases';

export function releaseUrl(version: string): string {
  return `${RELEASES_URL}/tag/v${version}`;
}
