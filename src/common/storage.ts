import type {
  AiHideStats,
  AiReason,
  Card,
  DailyStats,
  Deck,
  FeedBudgetState,
  KeywordGroup,
  Note,
  Notebook,
  Settings,
  Stats,
  ReviewRecord,
  ShadowScript,
  IpaProgress,
  IpaStudyStats,
  IpaCustomWord,
  PronAudioCredits,
  MwUsage,
} from './types';
import { STORAGE_KEYS, DEFAULT_SETTINGS, EMPTY_FEED_BUDGET, emptyAiHideStats, flattenEnabledKeywords, generateId } from './types';
import { applyUsage, normalizeBudget } from './feedBudget';

// Batch size for chunked operations
const BATCH_SIZE = 100;

// Generic storage helpers
async function get<T>(key: string, defaultValue: T): Promise<T> {
  try {
    const result = await chrome.storage.local.get(key);
    return result[key] !== undefined ? (result[key] as T) : defaultValue;
  } catch {
    return defaultValue;
  }
}

async function set<T>(key: string, value: T): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

// Multi-key helpers for modules that keep one key per record (focus days).
export async function getMany(keys: string[]): Promise<Record<string, unknown>> {
  if (keys.length === 0) return {};
  return chrome.storage.local.get(keys);
}

export async function setMany(values: Record<string, unknown>): Promise<void> {
  if (Object.keys(values).length === 0) return;
  await chrome.storage.local.set(values);
}

export async function removeKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await chrome.storage.local.remove(keys);
}

export async function getPdfAnnotationFontSize(): Promise<number> {
  const value = await get<number>(STORAGE_KEYS.PDF_ANNOTATION_FONT_SIZE, 16);
  return Number.isFinite(value) && value >= 1 ? value : 16;
}

export async function savePdfAnnotationFontSize(fontSize: number): Promise<void> {
  if (!Number.isFinite(fontSize) || fontSize < 1) {
    throw new RangeError('PDF annotation font size must be at least 1');
  }
  await set(STORAGE_KEYS.PDF_ANNOTATION_FONT_SIZE, fontSize);
}

// Deck Operations
export async function getDecks(): Promise<Deck[]> {
  return get<Deck[]>(STORAGE_KEYS.DECKS, []);
}

export async function saveDecks(decks: Deck[]): Promise<void> {
  await set(STORAGE_KEYS.DECKS, decks);
}

export async function getDeck(deckId: string): Promise<Deck | undefined> {
  const decks = await getDecks();
  return decks.find(d => d.id === deckId);
}

export async function saveDeck(deck: Deck): Promise<Deck> {
  const decks = await getDecks();
  const index = decks.findIndex(d => d.id === deck.id);
  const updatedDeck = { ...deck, updatedAt: Date.now() };
  
  if (index >= 0) {
    decks[index] = updatedDeck;
  } else {
    decks.push(updatedDeck);
  }
  
  await saveDecks(decks);
  return updatedDeck;
}

export async function deleteDeck(deckId: string): Promise<void> {
  // Delete deck
  const decks = await getDecks();
  await saveDecks(decks.filter(d => d.id !== deckId));
  
  // Delete all cards in deck
  const cards = await getCards();
  await saveCards(cards.filter(c => c.deckId !== deckId));
}

// Card Operations
export async function getCards(deckId?: string): Promise<Card[]> {
  const cards = await get<Card[]>(STORAGE_KEYS.CARDS, []);
  if (deckId) {
    return cards.filter(c => c.deckId === deckId);
  }
  return cards;
}

export async function saveCards(cards: Card[]): Promise<void> {
  await set(STORAGE_KEYS.CARDS, cards);
}

export async function getCard(cardId: string): Promise<Card | undefined> {
  const cards = await getCards();
  return cards.find(c => c.id === cardId);
}

export async function saveCard(card: Card): Promise<Card> {
  const cards = await getCards();
  const index = cards.findIndex(c => c.id === card.id);
  const updatedCard = { ...card, updatedAt: Date.now() };
  
  if (index >= 0) {
    cards[index] = updatedCard;
  } else {
    cards.push(updatedCard);
  }
  
  await saveCards(cards);
  return updatedCard;
}

export async function deleteCard(cardId: string): Promise<void> {
  const cards = await getCards();
  await saveCards(cards.filter(c => c.id !== cardId));
}

// Batch Import with Chunking
export async function batchImportCards(newCards: Card[]): Promise<number> {
  const existingCards = await getCards();
  const allCards = [...existingCards];
  
  // Process in chunks to avoid hitting storage limits
  for (let i = 0; i < newCards.length; i += BATCH_SIZE) {
    const chunk = newCards.slice(i, i + BATCH_SIZE);
    allCards.push(...chunk);
    
    // Save after each chunk
    await saveCards(allCards);
  }
  
  return newCards.length;
}

// Settings Operations

// One-shot migration: existing installs may have a flat `blockedKeywords`
// list but no `keywordGroups`. Bucket the legacy list into a single
// "Uncategorized" group so the new grouped UI has something to render. After
// the first save it persists as a real group and this path is never taken
// again. Pure / idempotent so it's safe to test directly.
export function migrateKeywordGroups(stored: Partial<Settings>): KeywordGroup[] {
  const existing = stored.keywordGroups;
  if (Array.isArray(existing) && existing.length > 0) return existing;
  const legacy = Array.isArray(stored.blockedKeywords) ? stored.blockedKeywords : [];
  if (legacy.length === 0) return [];
  return [{
    id: 'uncategorized',
    label: 'Uncategorized',
    enabled: true,
    keywords: [...legacy],
  }];
}

// Old installs saved 'browser' only because it was the default. Move them to
// 'local' once, then keep whatever the user picks afterwards. Pure so the
// test can call it directly.
export function migratePronEngine(
  stored: Partial<Settings>,
): { engine: Settings['pronCheckEngine']; migrated: true } | null {
  if (stored.pronEngineMigrated === true) return null;
  const engine = stored.pronCheckEngine;
  return { engine: engine === undefined || engine === 'browser' ? 'local' : engine, migrated: true };
}

let pronMigrationWrite: Promise<void> | null = null;

async function persistPronEngineMigration(): Promise<void> {
  // Re-read before writing so a save that landed in between is not overwritten.
  const fresh = await get<Partial<Settings>>(STORAGE_KEYS.SETTINGS, {});
  const result = migratePronEngine(fresh);
  if (!result) return;
  await set(STORAGE_KEYS.SETTINGS, {
    ...fresh,
    pronCheckEngine: result.engine,
    pronEngineMigrated: true,
  });
}

export async function getSettings(): Promise<Settings> {
  let settings = await get<Partial<Settings>>(STORAGE_KEYS.SETTINGS, {});
  const pronMigration = migratePronEngine(settings);
  if (pronMigration) {
    settings = { ...settings, pronCheckEngine: pronMigration.engine, pronEngineMigrated: true };
    // One shared write per page load, so parallel callers do not race.
    pronMigrationWrite ??= persistPronEngineMigration()
      .catch(() => { /* retried on the next read */ })
      .finally(() => { pronMigrationWrite = null; });
    await pronMigrationWrite;
  }
  const keywordGroups = migrateKeywordGroups(settings);
  const merged: Settings = { ...DEFAULT_SETTINGS, ...settings, keywordGroups };
  // Always derive blockedKeywords from enabled groups so the content blocker
  // never sees stale entries (e.g. a group flipped off but its keywords still
  // hanging around in the legacy flat list).
  merged.blockedKeywords = flattenEnabledKeywords(keywordGroups);
  if (!merged.pronCambridgeMigrated) {
    if (!merged.pronSourceOrder.includes('cambridge')) {
      merged.pronSourceOrder = ['cambridge', ...merged.pronSourceOrder];
    }
    merged.pronCambridgeMigrated = true;
  }
  // The UK voice source was removed. A saved order must not keep it, or preload
  // would count an old UK clip as cached.
  merged.pronSourceOrder = merged.pronSourceOrder.filter((id) => id !== 'google-gb');
  // The text-only Messenger theme was renamed from "mono" to "cli".
  if ((merged.messengerTheme as string) === 'mono') merged.messengerTheme = 'cli';
  return merged;
}

// Every settings write in this context goes through one queue. Without it, two
// quick saves (two "Block channel" clicks, or a click during a keyword-hits
// flush) both start from the same old settings and the second one wins.
let settingsQueue: Promise<unknown> = Promise.resolve();

// `change` gets the settings as they are when its turn comes, so a value that
// depends on the current settings must be computed inside it. Do not call
// saveSettings or updateSettings from `change`: it would wait for itself.
export function updateSettings(change: (current: Settings) => Partial<Settings>): Promise<Settings> {
  const run = settingsQueue.then(async () => {
    const current = await getSettings();
    return writeSettings(current, change(current));
  });
  settingsQueue = run.catch(() => undefined);
  return run;
}

export function saveSettings(settings: Partial<Settings>): Promise<Settings> {
  return updateSettings(() => settings);
}

async function writeSettings(current: Settings, settings: Partial<Settings>): Promise<Settings> {
  const updated: Settings = { ...current, ...settings };
  // Recompute the flat list whenever groups change. If the caller passed
  // `blockedKeywords` explicitly, ignore it -- the grouped store is the
  // source of truth and we never want callers diverging the two.
  updated.blockedKeywords = flattenEnabledKeywords(updated.keywordGroups);
  // Drop keywordHits entries that no longer match any keyword in any group
  // (case-insensitive). Keeps the all-time counter map from growing
  // forever as users churn through topic ideas. Run only when groups were
  // actually part of this save so a hits-only increment doesn't trigger a
  // prune race against an in-flight group edit.
  if ('keywordGroups' in settings) {
    const live = new Set<string>();
    for (const g of updated.keywordGroups) {
      for (const kw of g.keywords) live.add(kw.toLowerCase());
    }
    const pruned: Record<string, number> = {};
    for (const [kw, hits] of Object.entries(updated.keywordHits)) {
      if (live.has(kw.toLowerCase())) pruned[kw] = hits;
    }
    updated.keywordHits = pruned;
  }
  await set(STORAGE_KEYS.SETTINGS, updated);
  return updated;
}

// Mint a fresh KeywordGroup id. Wraps generateId so call sites in the
// dashboard don't need to import generateId just to create a group.
export function newKeywordGroupId(): string {
  return `kg-${generateId()}`;
}

// Stats Operations
export async function getStats(): Promise<Stats> {
  return get<Stats>(STORAGE_KEYS.STATS, {
    totalReviews: 0,
    totalCards: 0,
    averageAccuracy: 0,
    currentStreak: 0,
    longestStreak: 0,
    lastReviewDate: null,
    dailyStats: [],
    reviewHistory: [],
  });
}

export async function saveStats(stats: Stats): Promise<void> {
  await set(STORAGE_KEYS.STATS, stats);
}

// Daily stats are kept long enough to backfill the annual heatmap with margin.
const DAILY_STATS_RETENTION_DAYS = 400;

function todayKey(): string {
  return new Date().toISOString().split('T')[0];
}

function pruneDailyStats(list: DailyStats[]): DailyStats[] {
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - DAILY_STATS_RETENTION_DAYS);
  const cutoffStr = cutoffDate.toISOString().split('T')[0];
  return list.filter(d => d.date >= cutoffStr);
}

function ensureToday(stats: Stats, today: string): DailyStats {
  let todayStats = stats.dailyStats.find(d => d.date === today);
  if (!todayStats) {
    todayStats = {
      date: today,
      reviews: 0,
      correct: 0,
      incorrect: 0,
      averageEase: 0,
    };
    stats.dailyStats.push(todayStats);
  }
  return todayStats;
}

export async function recordReview(record: ReviewRecord): Promise<void> {
  const stats = await getStats();
  const today = todayKey();

  // Add to review history
  stats.reviewHistory.push(record);

  // Keep only last 1000 reviews in history
  if (stats.reviewHistory.length > 1000) {
    stats.reviewHistory = stats.reviewHistory.slice(-1000);
  }

  // Update totals
  stats.totalReviews++;

  // Update daily stats
  const todayStats = ensureToday(stats, today);

  todayStats.reviews++;
  if (record.grade >= 2) {
    todayStats.correct++;
  } else {
    todayStats.incorrect++;
  }
  todayStats.practiceMs = (todayStats.practiceMs ?? 0) + (record.responseTimeMs || 0);

  // Update streak
  if (stats.lastReviewDate !== today) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.toISOString().split('T')[0];

    if (stats.lastReviewDate === yesterdayStr) {
      stats.currentStreak++;
    } else if (stats.lastReviewDate !== today) {
      stats.currentStreak = 1;
    }

    stats.longestStreak = Math.max(stats.longestStreak, stats.currentStreak);
    stats.lastReviewDate = today;
  }

  // Recalculate average accuracy
  const totalCorrect = stats.dailyStats.reduce((sum, d) => sum + d.correct, 0);
  const totalReviews = stats.dailyStats.reduce((sum, d) => sum + d.reviews, 0);
  stats.averageAccuracy = totalReviews > 0 ? totalCorrect / totalReviews : 0;

  stats.dailyStats = pruneDailyStats(stats.dailyStats);

  await saveStats(stats);
}

export async function recordShadowMs(ms: number): Promise<void> {
  if (!Number.isFinite(ms) || ms <= 0) return;
  const stats = await getStats();
  const today = todayKey();
  const todayStats = ensureToday(stats, today);
  todayStats.shadowSec = (todayStats.shadowSec ?? 0) + Math.round(ms / 1000);
  stats.dailyStats = pruneDailyStats(stats.dailyStats);
  await saveStats(stats);
}

export async function recordConversationTurn(): Promise<void> {
  const stats = await getStats();
  const today = todayKey();
  const todayStats = ensureToday(stats, today);
  todayStats.conversationCount = (todayStats.conversationCount ?? 0) + 1;
  stats.dailyStats = pruneDailyStats(stats.dailyStats);
  await saveStats(stats);
}

export async function recordNoteAdded(): Promise<void> {
  const stats = await getStats();
  const today = todayKey();
  const todayStats = ensureToday(stats, today);
  todayStats.notesAdded = (todayStats.notesAdded ?? 0) + 1;
  stats.dailyStats = pruneDailyStats(stats.dailyStats);
  await saveStats(stats);
}

// AI pronunciation-check completion. Tracks today's count + a running mean
// of the run's average score so the Stats tab can show a daily rollup. Only
// saved runs (above the LOW_SCORE_THRESHOLD) are passed in -- low-score
// drafts are filtered upstream so this counter measures real attempts.
export async function recordPronCheckRun(averageScore: number): Promise<void> {
  if (!Number.isFinite(averageScore)) return;
  const score = Math.max(0, Math.min(100, averageScore));
  const stats = await getStats();
  const today = todayKey();
  const todayStats = ensureToday(stats, today);
  const prevRuns = todayStats.pronCheckRuns ?? 0;
  const prevAvg = todayStats.pronCheckAvgScore ?? 0;
  const nextRuns = prevRuns + 1;
  // Incremental running mean to avoid replaying every run on update.
  todayStats.pronCheckAvgScore = (prevAvg * prevRuns + score) / nextRuns;
  todayStats.pronCheckRuns = nextRuns;
  const prevBest = todayStats.pronCheckBestScore ?? 0;
  if (score > prevBest) todayStats.pronCheckBestScore = score;
  stats.dailyStats = pruneDailyStats(stats.dailyStats);
  await saveStats(stats);
}

// Due Queue Operations
export async function getDueCards(limit: number = 100): Promise<Card[]> {
  const now = Date.now();
  const cards = await getCards();
  
  return cards
    .filter(c => c.due <= now)
    .sort((a, b) => a.due - b.due)
    .slice(0, limit);
}

export async function getNextCardForDomain(_domain: string): Promise<Card | null> {
  // For now, domain doesn't affect card selection
  // Could be extended to filter by deck tags or card categories
  const dueCards = await getDueCards(1);
  return dueCards[0] || null;
}

// Paused Sites Operations
interface PausedSite {
  domain: string;
  until: number; // Unix timestamp
}

export async function getPausedSites(): Promise<PausedSite[]> {
  const sites = await get<PausedSite[]>(STORAGE_KEYS.PAUSED_SITES, []);
  // Filter out expired pauses
  const now = Date.now();
  return sites.filter(s => s.until > now);
}

export async function pauseSite(domain: string, minutes: number): Promise<void> {
  const sites = await getPausedSites();
  const until = Date.now() + minutes * 60 * 1000;
  
  const existing = sites.find(s => s.domain === domain);
  if (existing) {
    existing.until = until;
  } else {
    sites.push({ domain, until });
  }
  
  await set(STORAGE_KEYS.PAUSED_SITES, sites);
}

export async function isSitePaused(domain: string): Promise<boolean> {
  const sites = await getPausedSites();
  return sites.some(s => s.domain === domain);
}

// Feed Budget Operations (Facebook home feed time limit)

// Raw stored state. Content scripts read this at document_start, so they
// apply normalizeBudget themselves instead of waking the service worker.
export async function getRawFeedBudget(): Promise<FeedBudgetState> {
  const state = await get<FeedBudgetState>(STORAGE_KEYS.FEED_BUDGET, EMPTY_FEED_BUDGET);
  return { ...EMPTY_FEED_BUDGET, ...state };
}

export async function getFeedBudget(): Promise<FeedBudgetState> {
  const [state, settings] = await Promise.all([getRawFeedBudget(), getSettings()]);
  return normalizeBudget(state, Date.now(), settings);
}

// Several tabs can report usage at the same time. Chaining the
// read-modify-write keeps one report from overwriting another.
let feedBudgetQueue: Promise<unknown> = Promise.resolve();

export function addFeedBudgetUsage(ms: number): Promise<FeedBudgetState> {
  const run = feedBudgetQueue.then(async () => {
    const [state, settings] = await Promise.all([getRawFeedBudget(), getSettings()]);
    if (!settings.feedLimitEnabled) return normalizeBudget(state, Date.now(), settings);
    const next = applyUsage(state, ms, Date.now(), settings);
    if (next !== state) await set(STORAGE_KEYS.FEED_BUDGET, next);
    return next;
  });
  feedBudgetQueue = run.catch(() => undefined);
  return run;
}

// Snoozed Cards Operations
interface SnoozedCard {
  cardId: string;
  until: number;
}

const SNOOZED_CARDS_KEY = 'scrolllearn_snoozed_cards';

export async function getSnoozedCards(): Promise<SnoozedCard[]> {
  const cards = await get<SnoozedCard[]>(SNOOZED_CARDS_KEY, []);
  const now = Date.now();
  return cards.filter(c => c.until > now);
}

export async function snoozeCard(cardId: string, minutes: number): Promise<void> {
  const cards = await getSnoozedCards();
  const until = Date.now() + minutes * 60 * 1000;
  
  const existing = cards.find(c => c.cardId === cardId);
  if (existing) {
    existing.until = until;
  } else {
    cards.push({ cardId, until });
  }
  
  await set(SNOOZED_CARDS_KEY, cards);
}

export async function isCardSnoozed(cardId: string): Promise<boolean> {
  const cards = await getSnoozedCards();
  return cards.some(c => c.cardId === cardId);
}

// Notes Operations
function normalizeNoteText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

export async function getNotes(): Promise<Note[]> {
  return get<Note[]>(STORAGE_KEYS.NOTES, []);
}

export async function saveNote(note: Note): Promise<Note> {
  const notes = await getNotes();

  // Permanent dedupe by normalized text (case-insensitive, whitespace-collapsed).
  // Identical captures from any domain or time return the original note instead
  // of stacking duplicates. When the incoming save carries enrichment the
  // existing note lacks (translation, senses, derivedForms), merge it in so a
  // re-capture after enabling auto-translate still adds value.
  const normalized = normalizeNoteText(note.text);
  if (normalized) {
    const existingIndex = notes.findIndex(n => normalizeNoteText(n.text) === normalized);
    if (existingIndex >= 0 && notes[existingIndex].id !== note.id) {
      const existing = notes[existingIndex];
      let merged = existing;
      if (!existing.translation && note.translation) {
        merged = { ...merged, translation: note.translation, translationLang: note.translationLang };
      }
      if ((!existing.senses || existing.senses.length === 0) && note.senses && note.senses.length > 0) {
        merged = { ...merged, senses: note.senses };
      }
      if ((!existing.derivedForms || existing.derivedForms.length === 0) && note.derivedForms && note.derivedForms.length > 0) {
        merged = { ...merged, derivedForms: note.derivedForms };
      }
      if (merged !== existing) {
        notes[existingIndex] = merged;
        await set(STORAGE_KEYS.NOTES, notes);
      }
      return merged;
    }
  }

  // Replace if id collides, otherwise append
  const index = notes.findIndex(n => n.id === note.id);
  const isBrandNew = index < 0;
  if (index >= 0) {
    notes[index] = note;
  } else {
    notes.push(note);
  }

  await set(STORAGE_KEYS.NOTES, notes);
  if (isBrandNew) {
    // Stat counter only ticks on a genuinely-new capture, not on the dedupe-merge
    // return path above (which already short-circuits) or an id-collision update.
    await recordNoteAdded();
  }
  return note;
}

export async function deleteNote(noteId: string): Promise<void> {
  const notes = await getNotes();
  await set(STORAGE_KEYS.NOTES, notes.filter(n => n.id !== noteId));
}

export async function clearNotes(): Promise<void> {
  await set(STORAGE_KEYS.NOTES, []);
}

export async function pruneNotesOlderThan(days: number): Promise<number> {
  if (days <= 0) return 0;
  const notes = await getNotes();
  const cutoff = Date.now() - days * 86400000;
  const kept = notes.filter(n => n.createdAt >= cutoff);
  const removed = notes.length - kept.length;
  if (removed > 0) {
    await set(STORAGE_KEYS.NOTES, kept);
  }
  return removed;
}

// Notebooks Operations
//
// Only metadata lives here. Bodies + attachment Blobs live in IndexedDB via
// notebookStore.ts so multi-MB markdown blobs do not fan through every
// chrome.storage.onChanged event on every keystroke.
export async function getNotebooks(): Promise<Notebook[]> {
  return get<Notebook[]>(STORAGE_KEYS.NOTEBOOKS, []);
}

export async function saveNotebooks(notebooks: Notebook[]): Promise<void> {
  await set(STORAGE_KEYS.NOTEBOOKS, notebooks);
}

export async function getNotebook(id: string): Promise<Notebook | undefined> {
  const notebooks = await getNotebooks();
  return notebooks.find(n => n.id === id);
}

export async function saveNotebook(notebook: Notebook): Promise<Notebook> {
  const notebooks = await getNotebooks();
  const index = notebooks.findIndex(n => n.id === notebook.id);
  const updated = { ...notebook, updatedAt: Date.now() };
  if (index >= 0) {
    notebooks[index] = updated;
  } else {
    notebooks.push(updated);
  }
  await saveNotebooks(notebooks);
  return updated;
}

export async function deleteNotebook(id: string): Promise<void> {
  const notebooks = await getNotebooks();
  await saveNotebooks(notebooks.filter(n => n.id !== id));
}

// One-shot seed flag, gating the bundled sample notebooks. The dashboard
// reads this on mount; if it is false (and no user notebooks exist) it
// seeds the samples and sets it. Deleting the samples afterwards does not
// resurrect them because the flag stays true forever.
export async function isNotebooksSeeded(): Promise<boolean> {
  return get<boolean>(STORAGE_KEYS.NOTEBOOKS_SEEDED, false);
}

export async function markNotebooksSeeded(): Promise<void> {
  await set(STORAGE_KEYS.NOTEBOOKS_SEEDED, true);
}

// Rewrite folderPath prefixes for every notebook under `fromPath` to `toPath`.
// Used by FolderTree's rename and drag-move flows. Idempotent when fromPath
// === toPath. Empty string means "root".
export async function moveNotebookFolder(fromPath: string, toPath: string): Promise<number> {
  if (fromPath === toPath) return 0;
  const notebooks = await getNotebooks();
  const now = Date.now();
  let touched = 0;
  const next = notebooks.map(nb => {
    if (nb.folderPath === fromPath || nb.folderPath.startsWith(fromPath + '/')) {
      const tail = nb.folderPath.slice(fromPath.length);
      touched++;
      return { ...nb, folderPath: toPath + tail, updatedAt: now };
    }
    return nb;
  });
  if (touched > 0) {
    await saveNotebooks(next);
  }
  return touched;
}

// Export all cards as JSON
export async function exportDeck(deckId: string): Promise<{ deck: Deck; cards: Card[] } | null> {
  const deck = await getDeck(deckId);
  if (!deck) return null;
  
  const cards = await getCards(deckId);
  return { deck, cards };
}

// Export all data
export async function exportAllData(): Promise<{
  decks: Deck[];
  cards: Card[];
  settings: Settings;
  stats: Stats;
}> {
  const [decks, cards, settings, stats] = await Promise.all([
    getDecks(),
    getCards(),
    getSettings(),
    getStats(),
  ]);
  
  return { decks, cards, settings, stats };
}

// Import all data
export async function importAllData(data: {
  decks?: Deck[];
  cards?: Card[];
  settings?: Partial<Settings>;
}): Promise<void> {
  if (data.decks) {
    await saveDecks(data.decks);
  }
  if (data.cards) {
    await saveCards(data.cards);
  }
  if (data.settings) {
    await saveSettings(data.settings);
  }
}

// Clear all data
export async function clearAllData(): Promise<void> {
  await chrome.storage.local.clear();
}

// Shadow Scripts
export async function getShadowScripts(): Promise<ShadowScript[]> {
  return get<ShadowScript[]>(STORAGE_KEYS.SHADOW_SCRIPTS, []);
}

export async function saveShadowScript(script: ShadowScript): Promise<ShadowScript> {
  const scripts = await getShadowScripts();
  const idx = scripts.findIndex(s => s.id === script.id);
  if (idx >= 0) {
    scripts[idx] = script;
  } else {
    scripts.unshift(script);
  }
  await set(STORAGE_KEYS.SHADOW_SCRIPTS, scripts);
  return script;
}

export async function deleteShadowScript(scriptId: string): Promise<void> {
  const scripts = await getShadowScripts();
  await set(STORAGE_KEYS.SHADOW_SCRIPTS, scripts.filter(s => s.id !== scriptId));
}

// IPA reception progress
export async function getIpaProgress(): Promise<IpaProgress> {
  return get<IpaProgress>(STORAGE_KEYS.IPA_PROGRESS, {});
}

export async function saveIpaProgress(progress: IpaProgress): Promise<IpaProgress> {
  await set(STORAGE_KEYS.IPA_PROGRESS, progress);
  return progress;
}

// IPA study calendar (for streak)
export async function getIpaStats(): Promise<IpaStudyStats> {
  return get<IpaStudyStats>(STORAGE_KEYS.IPA_STATS, { practiceDates: [] });
}

export async function saveIpaStats(stats: IpaStudyStats): Promise<IpaStudyStats> {
  await set(STORAGE_KEYS.IPA_STATS, stats);
  return stats;
}

// Words typed in the Foundation word checker (capped so storage stays small).
export const MAX_IPA_CUSTOM_WORDS = 200;

export async function getIpaCustomWords(): Promise<IpaCustomWord[]> {
  return get<IpaCustomWord[]>(STORAGE_KEYS.IPA_CUSTOM_WORDS, []);
}

export async function saveIpaCustomWords(words: IpaCustomWord[]): Promise<IpaCustomWord[]> {
  const next = words.slice(0, MAX_IPA_CUSTOM_WORDS);
  await set(STORAGE_KEYS.IPA_CUSTOM_WORDS, next);
  return next;
}

export async function getPronAudioCredits(): Promise<PronAudioCredits> {
  return get<PronAudioCredits>(STORAGE_KEYS.PRON_AUDIO_CREDITS, {});
}

export async function savePronAudioCredits(credits: PronAudioCredits): Promise<void> {
  await set(STORAGE_KEYS.PRON_AUDIO_CREDITS, credits);
}

export async function getMwUsage(): Promise<MwUsage | null> {
  return get<MwUsage | null>(STORAGE_KEYS.MW_USAGE, null);
}

export async function saveMwUsage(usage: MwUsage): Promise<void> {
  await set(STORAGE_KEYS.MW_USAGE, usage);
}

// Revision of the on-device scorer model chosen by the learner's last update.
// Null means the revision bundled with this build (pinned.ts).
export async function getPronScorerRevision(): Promise<string | null> {
  const value = await get<string | null>(STORAGE_KEYS.PRON_SCORER_REVISION, null);
  return typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null;
}

export async function savePronScorerRevision(revision: string | null): Promise<void> {
  if (revision === null) {
    await chrome.storage.local.remove(STORAGE_KEYS.PRON_SCORER_REVISION);
    return;
  }
  await set(STORAGE_KEYS.PRON_SCORER_REVISION, revision);
}

// AI content-filter hide stats. The blocker posts one record_ai_hide message
// per hidden post; we accumulate per-day + all-time totals so the Stats tab
// can render a 7-day sparkline and the per-reason ledger. History is capped
// at 90 days; older entries fall off the end.
const AI_HIDE_HISTORY_DAYS = 90;

function aiHideTodayKey(now: number = Date.now()): string {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function getAiHideStats(): Promise<AiHideStats> {
  const raw = await get<AiHideStats | undefined>(STORAGE_KEYS.AI_HIDE_STATS, undefined);
  if (!raw) return emptyAiHideStats();
  const base = emptyAiHideStats();
  return {
    total: { ...base.total, ...raw.total },
    daily: Array.isArray(raw.daily) ? raw.daily : [],
  };
}

export async function recordAiHideHit(reason: AiReason, now: number = Date.now()): Promise<void> {
  const stats = await getAiHideStats();
  stats.total[reason] = (stats.total[reason] ?? 0) + 1;
  const date = aiHideTodayKey(now);
  let entry = stats.daily[stats.daily.length - 1];
  if (!entry || entry.date !== date) {
    entry = { date, counts: {} };
    stats.daily.push(entry);
  }
  entry.counts[reason] = (entry.counts[reason] ?? 0) + 1;
  // Trim history to the most recent N days. Keeps storage bounded under
  // sustained scrolling without losing the all-time totals.
  if (stats.daily.length > AI_HIDE_HISTORY_DAYS) {
    stats.daily = stats.daily.slice(stats.daily.length - AI_HIDE_HISTORY_DAYS);
  }
  await set(STORAGE_KEYS.AI_HIDE_STATS, stats);
}

