// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { findUsClip, isRefusal, saveCambridgeClip } from '../src/common/pronAudio/cambridge';
import { resolveWordAudio, type ResolveDeps } from '../src/common/pronAudio/resolve';
import { createMemoryStore } from '../src/common/pronAudio/store';

const header = (word: string, src: string) =>
  `<div class="pos-header"><div class="headword"><span class="hw">${word}</span></div>
   <span class="uk dpron-i"><audio><source type="audio/mpeg" src="/uk.mp3"></audio></span>
   ${src ? `<span class="us dpron-i"><audio><source type="audio/mpeg" src="${src}"></audio></span>` : ''}</div>`;

const page = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const clip = (bytes: number) => btoa('a'.repeat(bytes));

describe('findUsClip', () => {
  it('takes the US clip of the first headword that has one', () => {
    const doc = page(header('Pan', '') + header('pan', '/us/pan.mp3') + header('-pan', '/us/x.mp3'));
    expect(findUsClip(doc)).toEqual({ word: 'pan', src: '/us/pan.mp3' });
  });
  it('matches only the asked word', () => {
    const doc = page(header('coo', '/us/coo.mp3'));
    expect(findUsClip(doc, 'cooed')).toBeNull();
    expect(findUsClip(doc, 'Coo')?.src).toBe('/us/coo.mp3');
  });
  it('ignores phrases and pages without US audio', () => {
    expect(findUsClip(page(header('frying pan', '/us/f.mp3')))).toBeNull();
    expect(findUsClip(page(header('pan', '')))).toBeNull();
  });
});

describe('isRefusal', () => {
  it('treats only refusing statuses as a block', () => {
    expect([403, 429, 503].every(isRefusal)).toBe(true);
    expect([200, 404, 0, undefined].some(isRefusal)).toBe(false);
  });
});

describe('saveCambridgeClip', () => {
  it('stores a valid clip under the cambridge key', async () => {
    const store = createMemoryStore();
    expect(await saveCambridgeClip('Pan', clip(2000), 'audio/mpeg', store)).toBe(true);
    expect((await store.getClip('cambridge|pan'))?.blob.size).toBe(2000);
  });
  it('rejects non-audio, tiny and huge payloads', async () => {
    const store = createMemoryStore();
    expect(await saveCambridgeClip('pan', clip(2000), 'text/html', store)).toBe(false);
    expect(await saveCambridgeClip('pan', clip(10), 'audio/mpeg', store)).toBe(false);
    expect(await saveCambridgeClip('pan', clip(600_000), 'audio/mpeg', store)).toBe(false);
    expect(await saveCambridgeClip('a b', clip(2000), 'audio/mpeg', store)).toBe(false);
  });
});

describe('cambridge source', () => {
  const deps = (store = createMemoryStore()): ResolveDeps => ({
    fetchFn: vi.fn(async () => new Response('', { status: 404 })) as unknown as typeof fetch,
    store,
    now: () => 0,
    getMwKey: async () => '',
    mw: async () => null,
    openDict: async () => null,
  });
  it('plays a captured clip first', async () => {
    const d = deps();
    await saveCambridgeClip('pan', clip(2000), 'audio/mpeg', d.store);
    expect((await resolveWordAudio('pan', d))?.source).toBe('cambridge');
    expect(d.fetchFn).not.toHaveBeenCalled();
  });
  it('never remembers a miss, so a later visit is picked up', async () => {
    const d = deps();
    expect(await resolveWordAudio('pan', d)).toBeNull();
    expect(await d.store.getNegative('cambridge|pan')).toBeNull();
  });
});
