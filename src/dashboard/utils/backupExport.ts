// Reads chrome.storage.local and the extension's IndexedDB stores into one
// backup file that Learn Desk on the iPad can import.

import type { Notebook } from '../../common/types';
import { STORAGE_KEYS } from '../../common/types';
import {
  backupFileName,
  buildBackup,
  bytesToBase64,
  type BackupAttachment,
  type BackupPdfRecord,
} from '../../common/backup';
import { getBody, listAttachments } from '../../common/notebookStore';
import { getAllHighlights } from '../../pdfviewer/highlightStore';
import { getAll as getAllAnnotations } from '../../pdfviewer/annotations/store';

export async function exportBackupFile(opts: { includeApiKeys: boolean }): Promise<{ json: string; fileName: string }> {
  const now = Date.now();
  const kv = (await chrome.storage.local.get(null)) as Record<string, unknown>;
  const notebooks = Array.isArray(kv[STORAGE_KEYS.NOTEBOOKS]) ? (kv[STORAGE_KEYS.NOTEBOOKS] as Notebook[]) : [];

  const notebookBodies: Record<string, string> = {};
  const notebookAttachments: BackupAttachment[] = [];
  for (const nb of notebooks) {
    const body = await getBody(nb.id);
    if (body) notebookBodies[nb.id] = body;
    for (const a of await listAttachments(nb.id)) {
      notebookAttachments.push({
        id: a.id,
        notebookId: a.notebookId,
        mimeType: a.mime,
        filename: a.filename,
        createdAt: a.createdAt,
        base64: bytesToBase64(new Uint8Array(await a.blob.arrayBuffer())),
      });
    }
  }

  const manifest = chrome.runtime.getManifest();
  const file = buildBackup({
    app: { name: manifest.name, version: manifest.version },
    kv,
    notebookBodies,
    notebookAttachments,
    pdfAnnotations: (await getAllAnnotations()) as unknown as BackupPdfRecord[],
    pdfHighlights: (await getAllHighlights()) as unknown as BackupPdfRecord[],
    includeApiKeys: opts.includeApiKeys,
    now,
  });
  return { json: JSON.stringify(file), fileName: backupFileName(now) };
}
