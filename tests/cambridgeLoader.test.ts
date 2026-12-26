import { describe, expect, it, vi } from 'vitest';
import {
  createCambridgeLoader,
  MAX_MISSES_IN_ROW,
  type CambridgeLoaderDeps,
} from '../src/dashboard/components/shadow/ipa/cambridgeLoader';
import { PreloadStop } from '../src/dashboard/components/shadow/ipa/preloadRunner';

const setup = (result: 'saved' | 'missing' | 'blocked', over: Partial<CambridgeLoaderDeps> = {}) => {
  const tab = { fetchWord: vi.fn(async () => result), close: vi.fn(async () => {}) };
  const deps: CambridgeLoaderDeps = {
    openTab: vi.fn(async () => tab),
    isKnownMissing: async () => false,
    rememberMissing: vi.fn(async () => {}),
    wait: vi.fn(async () => {}),
    ...over,
  };
  return { tab, deps, loader: createCambridgeLoader(deps) };
};

describe('createCambridgeLoader', () => {
  it('uses one tab and pauses between words', async () => {
    const { loader, deps, tab } = setup('saved');
    expect(await loader.load('a')).toBe('loaded');
    await loader.load('b');
    expect(deps.openTab).toHaveBeenCalledTimes(1);
    expect(deps.wait).toHaveBeenCalledTimes(1);
    await loader.close();
    expect(tab.close).toHaveBeenCalled();
  });
  it('opens no tab for a known miss', async () => {
    const { loader, deps } = setup('saved', { isKnownMissing: async () => true });
    expect(await loader.load('a')).toBe('missing');
    expect(deps.openTab).not.toHaveBeenCalled();
  });
  it('ends the job on a refusal', async () => {
    const { loader } = setup('blocked');
    await expect(loader.load('a')).rejects.toBeInstanceOf(PreloadStop);
  });
  it('ends the job after many misses together', async () => {
    const { loader } = setup('missing');
    for (let i = 1; i < MAX_MISSES_IN_ROW; i++) expect(await loader.load(`w${i}`)).toBe('missing');
    await expect(loader.load('last')).rejects.toBeInstanceOf(PreloadStop);
  });
});
