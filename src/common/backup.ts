// Backup file shared with Learn Desk, the iPad app (learn-desk
// src/core/backup.ts holds the full format, including parse and merge).
// The extension only exports, so this file keeps the build side. Keep the
// two in step: a file made here must import in Learn Desk.

import { STORAGE_KEYS } from './types';

export const BACKUP_FORMAT = 'scrolllearn-backup';
export const BACKUP_VERSION = 1;

export interface BackupAttachment {
  id: string;
  notebookId: string;
  mimeType: string;
  filename?: string;
  createdAt?: number;
  base64: string;
}

export interface BackupPdfRecord {
  id: string;
  docId: string;
  [field: string]: unknown;
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: number;
  app: { name: string; version: string };
  kv: Record<string, unknown>;
  notebookBodies: Record<string, string>;
  notebookAttachments: BackupAttachment[];
  pdfAnnotations: BackupPdfRecord[];
  pdfHighlights: BackupPdfRecord[];
}

// Settings fields that hold a secret. They leave the browser only when the
// user ticks "Include API keys".
export const API_KEY_FIELDS = ['geminiApiKey', 'elevenLabsApiKey', 'kokoroApiToken', 'mwLearnersApiKey'] as const;

// Per-device state that means nothing on another device: caches, quota
// counters, updater, feed lock and focus tracker state.
export const DEVICE_LOCAL_KEYS: readonly string[] = [
  STORAGE_KEYS.UPDATE_INFO,
  STORAGE_KEYS.DUE_QUEUE,
  STORAGE_KEYS.PAUSED_SITES,
  STORAGE_KEYS.AI_QUALITY_CACHE,
  STORAGE_KEYS.GEMINI_API_USAGE,
  STORAGE_KEYS.FEED_BUDGET,
  STORAGE_KEYS.FOCUS_TRACKER,
  STORAGE_KEYS.FOCUS_CHECKIN,
  STORAGE_KEYS.PRON_AUDIO_CREDITS,
  STORAGE_KEYS.PRON_SCORER_REVISION,
  STORAGE_KEYS.MW_USAGE,
];

export function isBackupKvKey(key: string): boolean {
  return key.startsWith('scrolllearn_') && !DEVICE_LOCAL_KEYS.includes(key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function filterKvForBackup(
  kv: Record<string, unknown>,
  opts: { includeApiKeys: boolean },
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(kv)) {
    if (!isBackupKvKey(key)) continue;
    if (key === STORAGE_KEYS.SETTINGS && !opts.includeApiKeys && isRecord(value)) {
      const copy = { ...value };
      for (const field of API_KEY_FIELDS) delete copy[field];
      out[key] = copy;
    } else {
      out[key] = value;
    }
  }
  return out;
}

export interface BuildBackupInput {
  app: { name: string; version: string };
  kv: Record<string, unknown>;
  notebookBodies?: Record<string, string>;
  notebookAttachments?: BackupAttachment[];
  pdfAnnotations?: BackupPdfRecord[];
  pdfHighlights?: BackupPdfRecord[];
  includeApiKeys: boolean;
  now?: number;
}

export function buildBackup(input: BuildBackupInput): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: input.now ?? Date.now(),
    app: { name: input.app.name, version: input.app.version },
    kv: filterKvForBackup(input.kv, { includeApiKeys: input.includeApiKeys }),
    notebookBodies: { ...(input.notebookBodies ?? {}) },
    notebookAttachments: [...(input.notebookAttachments ?? [])],
    pdfAnnotations: [...(input.pdfAnnotations ?? [])],
    pdfHighlights: [...(input.pdfHighlights ?? [])],
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// Local date, so a backup made late in the evening carries today's date.
export function backupFileName(at: number = Date.now()): string {
  const d = new Date(at);
  return `scrolllearn-backup-${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}.json`;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  // Chunked so String.fromCharCode never gets more arguments than the
  // engine allows for large images.
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
