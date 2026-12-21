import { beforeEach, describe, expect, it } from 'vitest';
import { getSettings, migratePronEngine, saveSettings } from '../src/common/storage';
import { STORAGE_KEYS } from '../src/common/types';

function installChromeMock() {
  const store: Record<string, unknown> = {};
  (globalThis as unknown as { chrome: unknown }).chrome = {
    storage: {
      local: {
        get: async (key: string | string[]) => {
          const keys = Array.isArray(key) ? key : [key];
          const out: Record<string, unknown> = {};
          for (const k of keys) if (k in store) out[k] = store[k];
          return out;
        },
        set: async (entries: Record<string, unknown>) => {
          Object.assign(store, entries);
        },
      },
    },
  };
  return store;
}

describe('migratePronEngine', () => {
  it('moves a saved browser engine to local', () => {
    expect(migratePronEngine({ pronCheckEngine: 'browser' })).toEqual({ engine: 'local', migrated: true });
  });

  it('moves a missing engine to local', () => {
    expect(migratePronEngine({})).toEqual({ engine: 'local', migrated: true });
  });

  it('keeps gemini', () => {
    expect(migratePronEngine({ pronCheckEngine: 'gemini' })).toEqual({ engine: 'gemini', migrated: true });
  });

  it('does nothing once migrated', () => {
    expect(migratePronEngine({ pronCheckEngine: 'browser', pronEngineMigrated: true })).toBeNull();
  });
});

describe('getSettings pronunciation engine migration', () => {
  let store: Record<string, unknown>;
  beforeEach(() => {
    store = installChromeMock();
  });

  it('defaults a fresh install to local', async () => {
    const s = await getSettings();
    expect(s.pronCheckEngine).toBe('local');
    expect(s.pronEngineMigrated).toBe(true);
  });

  it('migrates a saved browser engine and persists it once', async () => {
    store[STORAGE_KEYS.SETTINGS] = { pronCheckEngine: 'browser', cardsPerQuiz: 7 };
    const s = await getSettings();
    expect(s.pronCheckEngine).toBe('local');
    const saved = store[STORAGE_KEYS.SETTINGS] as Record<string, unknown>;
    expect(saved.pronCheckEngine).toBe('local');
    expect(saved.pronEngineMigrated).toBe(true);
    expect(saved.cardsPerQuiz).toBe(7);
  });

  it('keeps a saved gemini engine', async () => {
    store[STORAGE_KEYS.SETTINGS] = { pronCheckEngine: 'gemini' };
    const s = await getSettings();
    expect(s.pronCheckEngine).toBe('gemini');
    expect((store[STORAGE_KEYS.SETTINGS] as Record<string, unknown>).pronEngineMigrated).toBe(true);
  });

  it('keeps an explicit browser choice made after the migration', async () => {
    store[STORAGE_KEYS.SETTINGS] = { pronCheckEngine: 'browser', pronEngineMigrated: true };
    expect((await getSettings()).pronCheckEngine).toBe('browser');
    await saveSettings({ pronCheckEngine: 'browser' });
    expect((await getSettings()).pronCheckEngine).toBe('browser');
  });

  it('survives a user switching to browser right after the first read', async () => {
    store[STORAGE_KEYS.SETTINGS] = { pronCheckEngine: 'browser' };
    await getSettings();
    await saveSettings({ pronCheckEngine: 'browser' });
    expect((await getSettings()).pronCheckEngine).toBe('browser');
  });
});
