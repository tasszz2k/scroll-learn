import { describe, expect, it } from 'vitest';
import { BACKUP_FORMAT, backupFileName, buildBackup, bytesToBase64 } from '../src/common/backup';
import { STORAGE_KEYS } from '../src/common/types';

const kv = {
  [STORAGE_KEYS.DECKS]: [{ id: 'd1', name: 'Deck', description: '', createdAt: 1, updatedAt: 2 }],
  [STORAGE_KEYS.SETTINGS]: { showAfterNPosts: 5, geminiApiKey: 'AIza-secret', elevenLabsApiKey: 'sk_x', kokoroApiToken: 'hf_y' },
  [STORAGE_KEYS.UPDATE_INFO]: { latest: '9.9.9' },
  [STORAGE_KEYS.FOCUS_TRACKER]: { open: true },
  scrolllearn_focus_day_2026_12_01: { total: 1 },
  unrelated_key: 1,
};

describe('extension backup builder', () => {
  it('writes the format Learn Desk imports', () => {
    const file = buildBackup({ app: { name: 'ScrollLearn', version: '1.29.0' }, kv, includeApiKeys: false, now: 42 });
    expect(file).toMatchObject({ format: BACKUP_FORMAT, version: 1, createdAt: 42, app: { name: 'ScrollLearn', version: '1.29.0' } });
    expect(file.notebookBodies).toEqual({});
    expect(file.notebookAttachments).toEqual([]);
    expect(file.pdfAnnotations).toEqual([]);
    expect(file.pdfHighlights).toEqual([]);
    expect(JSON.parse(JSON.stringify(file))).toEqual(file);
  });

  it('keeps scrolllearn_ data and drops device-local and foreign keys', () => {
    const file = buildBackup({ app: { name: 'ScrollLearn', version: '1' }, kv, includeApiKeys: false });
    expect(Object.keys(file.kv).sort()).toEqual([
      STORAGE_KEYS.DECKS,
      'scrolllearn_focus_day_2026_12_01',
      STORAGE_KEYS.SETTINGS,
    ].sort());
  });

  it('strips API keys unless the user opts in', () => {
    const without = buildBackup({ app: { name: 'S', version: '1' }, kv, includeApiKeys: false });
    expect(without.kv[STORAGE_KEYS.SETTINGS]).toEqual({ showAfterNPosts: 5 });
    const withKeys = buildBackup({ app: { name: 'S', version: '1' }, kv, includeApiKeys: true });
    expect(withKeys.kv[STORAGE_KEYS.SETTINGS]).toMatchObject({ geminiApiKey: 'AIza-secret', kokoroApiToken: 'hf_y' });
    // The caller's object is never changed.
    expect((kv[STORAGE_KEYS.SETTINGS] as Record<string, unknown>).geminiApiKey).toBe('AIza-secret');
  });

  it('names the file scrolllearn-backup-YYYY-MM-DD.json', () => {
    expect(backupFileName(new Date(2026, 11, 10, 22, 0).getTime())).toBe('scrolllearn-backup-2026-12-10.json');
  });

  it('encodes attachment bytes as base64', () => {
    expect(bytesToBase64(new Uint8Array([1, 2, 3, 250]))).toBe('AQID+g==');
  });
});
