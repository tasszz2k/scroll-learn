import { describe, expect, it } from 'vitest';
import { makeCanaryAudio, validateCanaryResult } from '../src/common/pronScorer/canary';
import { scorerUrls } from '../src/common/pronScorer/files';
import { MODEL_REVISION } from '../src/common/pronScorer/pinned';
import {
  RELEASES_URL,
  engineCompatible,
  fetchLatestEngineVersion,
  fetchLatestRevision,
  isNewerVersion,
  releaseUrl,
} from '../src/common/pronScorer/updates';

const SHA = 'a'.repeat(40);
const reply = (ok: boolean, body: unknown, status = ok ? 200 : 500) => async () => ({
  ok,
  status,
  json: async () => body,
});

describe('fetchLatestRevision', () => {
  it('returns the commit sha', async () => {
    expect(await fetchLatestRevision(reply(true, { sha: SHA }))).toBe(SHA);
  });

  it('rejects an HTTP error', async () => {
    await expect(fetchLatestRevision(reply(false, {}, 503))).rejects.toThrow('503');
  });

  it('rejects a body that is not a full sha', async () => {
    await expect(fetchLatestRevision(reply(true, { sha: 'main' }))).rejects.toThrow();
    await expect(fetchLatestRevision(reply(true, {}))).rejects.toThrow();
  });
});

describe('fetchLatestEngineVersion', () => {
  it('returns a plain version', async () => {
    expect(await fetchLatestEngineVersion(reply(true, { version: '1.5.2' }))).toBe('1.5.2');
  });

  it('returns null for a prerelease, an error or a network failure', async () => {
    expect(await fetchLatestEngineVersion(reply(true, { version: '2.0.0-beta.1' }))).toBeNull();
    expect(await fetchLatestEngineVersion(reply(false, {}))).toBeNull();
    expect(
      await fetchLatestEngineVersion(async () => {
        throw new Error('offline');
      }),
    ).toBeNull();
  });
});

describe('engineCompatible', () => {
  it('accepts patch differences only', () => {
    expect(engineCompatible('1.4.0', '1.4.9')).toBe(true);
    expect(engineCompatible('1.4.0', '1.5.0')).toBe(false);
    expect(engineCompatible('1.4.0', '2.4.0')).toBe(false);
  });
});

describe('isNewerVersion', () => {
  it('is true only for a higher version', () => {
    expect(isNewerVersion('1.4.0', '1.4.1')).toBe(true);
    expect(isNewerVersion('1.4.9', '1.5.0')).toBe(true);
    expect(isNewerVersion('1.4.0', '1.4.0')).toBe(false);
    expect(isNewerVersion('1.4.1', '1.4.0')).toBe(false);
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(false);
  });
});

describe('releaseUrl', () => {
  it('points at the GitHub tag for a version', () => {
    expect(releaseUrl('1.4.1')).toBe('https://github.com/moglearn/pronunciada/releases/tag/v1.4.1');
    expect(releaseUrl('1.4.1').startsWith(RELEASES_URL)).toBe(true);
  });
});

describe('scorerUrls', () => {
  it('builds both file urls from a revision and defaults to the bundled one', () => {
    const urls = scorerUrls(SHA);
    expect(urls.modelUrl).toBe(`https://huggingface.co/spaces/kimitonatsu/pronunciada/resolve/${SHA}/models/model.onnx`);
    expect(urls.bundleUrl.endsWith(`${SHA}/models/pronunciada-en.bin`)).toBe(true);
    expect(scorerUrls().revision).toBe(MODEL_REVISION);
  });
});

describe('canary', () => {
  const phones = [{ ipa: 'ʃ', prob: 0.5 }];
  const good = {
    prob: 0.4,
    words: [
      { text: 'I', prob: 0.3, phones },
      { text: 'say', prob: 0.2, phones },
      { text: 'ship', prob: 0.1, phones },
    ],
  };

  it('makes the same audio every time', () => {
    const a = makeCanaryAudio();
    const b = makeCanaryAudio();
    expect(a.length).toBe(25_600);
    expect(Array.from(a.slice(0, 5))).toEqual(Array.from(b.slice(0, 5)));
    expect(Math.max(...a.map(Math.abs))).toBeLessThanOrEqual(0.05);
  });

  it('accepts a well formed result', () => {
    expect(validateCanaryResult(good, 3)).toBeNull();
  });

  it('accepts an omitted word with no sounds', () => {
    const r = { ...good, words: [...good.words.slice(0, 2), { text: 'ship', prob: 0, omitted: true, phones: [] }] };
    expect(validateCanaryResult(r, 3)).toBeNull();
  });

  it('rejects a wrong shape, NaN, out of range and missing sounds', () => {
    expect(validateCanaryResult(null, 3)).not.toBeNull();
    expect(validateCanaryResult({ ...good, prob: Number.NaN }, 3)).not.toBeNull();
    expect(validateCanaryResult({ ...good, prob: 1.5 }, 3)).not.toBeNull();
    expect(validateCanaryResult(good, 4)).not.toBeNull();
    const noPhones = { ...good, words: [{ text: 'I', prob: 0.3, phones: [] }, good.words[1], good.words[2]] };
    expect(validateCanaryResult(noPhones, 3)).not.toBeNull();
    const badPhone = { ...good, words: [{ text: 'I', prob: 0.3, phones: [{ ipa: '', prob: 0.5 }] }, good.words[1], good.words[2]] };
    expect(validateCanaryResult(badPhone, 3)).not.toBeNull();
  });
});
