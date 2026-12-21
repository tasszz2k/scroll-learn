import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatApiKeys, hashApiKey, parseApiKeys } from '../src/common/gemini/keys';
import {
  bucketUtcDay,
  bucketUtcMinute,
  getUsageByKey,
  pickModelAndKey,
  type GeminiUsageByKey,
} from '../src/common/gemini/quota';
import { runGeminiJob } from '../src/common/gemini/router';
import { DEFAULT_SETTINGS, STORAGE_KEYS, type GeminiApiModelId } from '../src/common/types';

const T0 = Date.UTC(2026, 4, 2, 12, 0, 0);

describe('parseApiKeys', () => {
  it('splits on lines, commas and spaces and drops blanks and duplicates', () => {
    expect(parseApiKeys('a\nb, c ;d\n\n a')).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns an empty list for no key', () => {
    expect(parseApiKeys('')).toEqual([]);
    expect(parseApiKeys('  \n ')).toEqual([]);
    expect(parseApiKeys(undefined)).toEqual([]);
  });

  it('formats one key per line', () => {
    expect(formatApiKeys('a, b\nb')).toBe('a\nb');
  });

  it('hashes a key to a stable id that is not the key', () => {
    expect(hashApiKey('AIza-test')).toBe(hashApiKey(' AIza-test '));
    expect(hashApiKey('AIza-test')).not.toContain('AIza');
    expect(hashApiKey('')).toBe('');
  });
});

describe('pickModelAndKey', () => {
  // Volume order starts with the 500-per-day lite model.
  const FIRST: GeminiApiModelId = 'gemini-3.1-flash-lite-preview';
  const entry = (dayCount: number, cooldownUntil?: number) => ({
    dayBucket: bucketUtcDay(T0),
    dayCount,
    minuteBucket: bucketUtcMinute(T0),
    minuteCount: 0,
    cooldownUntil,
  });

  it('uses the key with the fewest calls today', () => {
    const usage: GeminiUsageByKey = { a: { [FIRST]: entry(10) }, b: { [FIRST]: entry(3) } };
    expect(pickModelAndKey('auto', 'volume', usage, ['a', 'b'], T0)).toEqual({ model: FIRST, keyId: 'b' });
  });

  it('keeps the model order and moves to the next key when one is cooling down', () => {
    const usage: GeminiUsageByKey = { a: { [FIRST]: entry(0, T0 + 60_000) } };
    expect(pickModelAndKey('auto', 'volume', usage, ['a', 'b'], T0)).toEqual({ model: FIRST, keyId: 'b' });
  });

  it('moves to the next model only when every key is out of room for this one', () => {
    const usage: GeminiUsageByKey = {
      a: { [FIRST]: entry(500) },
      b: { [FIRST]: entry(0, T0 + 60_000) },
    };
    const pick = pickModelAndKey('auto', 'volume', usage, ['a', 'b'], T0);
    expect(pick).not.toBeNull();
    expect(pick?.model).not.toBe(FIRST);
  });

  it('returns null for a pinned model when no key has room', () => {
    const usage: GeminiUsageByKey = { a: { [FIRST]: entry(500) }, b: { [FIRST]: entry(500) } };
    expect(pickModelAndKey(FIRST, 'volume', usage, ['a', 'b'], T0)).toBeNull();
  });

  it('returns null when there are no keys', () => {
    expect(pickModelAndKey('auto', 'volume', {}, [], T0)).toBeNull();
  });
});

// Minimal chrome.storage.local, enough for getSettings and the usage counters.
function installChromeStub(geminiApiKey: string) {
  const store: Record<string, unknown> = {
    [STORAGE_KEYS.SETTINGS]: { ...DEFAULT_SETTINGS, geminiApiKey, geminiPreferredModel: 'auto', geminiAutoStrategy: 'volume' },
  };
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: vi.fn(async (keys: string | string[] | Record<string, unknown>) => {
          const ks = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
          const out: Record<string, unknown> = {};
          for (const k of ks) if (k in store) out[k] = store[k];
          return out;
        }),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          Object.assign(store, obj);
        }),
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
    runtime: { id: 'test', lastError: undefined },
  };
}

function sse(text: string): Response {
  const frame = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`;
  return new Response(frame, { status: 200 });
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: { message } }), { status });
}

// Records the key of every generate call and lets the test answer per key.
function stubFetch(answer: (key: string) => Response) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
    const key = String((init?.headers as Record<string, string>)['x-goog-api-key']);
    calls.push(key);
    return answer(key);
  }));
  return calls;
}

describe('runGeminiJob with several keys', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('retries with the next key after a 429 and skips the spent key next time', async () => {
    installChromeStub('key-a\nkey-b');
    const calls = stubFetch(key => (key === 'key-a' ? jsonError('Resource has been exhausted', 429) : sse(`from ${key}`)));

    const first = await runGeminiJob({ prompt: 'hi', mode: 'explain' });
    expect(first).toMatchObject({ ok: true, source: 'api', text: 'from key-b' });
    expect(calls).toEqual(['key-a', 'key-b']);

    calls.length = 0;
    const second = await runGeminiJob({ prompt: 'hi', mode: 'explain' });
    expect(second.ok).toBe(true);
    expect(calls).toEqual(['key-b']);
  });

  it('counts calls for the key that answered', async () => {
    installChromeStub('key-a\nkey-b');
    stubFetch(key => sse(`from ${key}`));

    await runGeminiJob({ prompt: 'hi', mode: 'explain' });
    await runGeminiJob({ prompt: 'hi', mode: 'explain' });

    const usage = await getUsageByKey();
    const model: GeminiApiModelId = 'gemini-3.1-flash-lite-preview';
    const a = usage[hashApiKey('key-a')]?.[model]?.dayCount ?? 0;
    const b = usage[hashApiKey('key-b')]?.[model]?.dayCount ?? 0;
    // The second job picks the key with fewer calls.
    expect([a, b]).toEqual([1, 1]);
  });

  it('skips a rejected key and answers with the next one', async () => {
    installChromeStub('bad-key\ngood-key');
    const calls = stubFetch(key =>
      key === 'bad-key' ? jsonError('API key not valid. Please pass a valid API key.', 400) : sse('ok'),
    );

    const result = await runGeminiJob({ prompt: 'hi', mode: 'explain' });

    expect(result).toMatchObject({ ok: true, source: 'api', text: 'ok' });
    expect(calls).toEqual(['bad-key', 'good-key']);
  });

  it('keeps a single key working as before', async () => {
    installChromeStub('only-key');
    const calls = stubFetch(() => sse('hello'));

    const result = await runGeminiJob({ prompt: 'hi', mode: 'explain' });

    expect(result).toMatchObject({ ok: true, source: 'api', text: 'hello' });
    expect(calls).toEqual(['only-key']);
  });
});
