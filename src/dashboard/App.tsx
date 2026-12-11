import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import DeckList from './components/DeckList';
import Guide from './components/Guide';
import ImportPanel, { type PendingImport } from './components/ImportPanel';
// Lazy-load the Notebooks tab so its TipTap + marked + DOMPurify dependencies
// (~250 kB raw) don't ship in the dashboard's initial chunk. The import only
// fires the first time the user opens the Notebooks tab.
const NotebooksPanel = lazy(() => import('./components/notebooks/NotebooksPanel'));
import NotesPanel from './components/NotesPanel';
import Settings from './components/Settings';
import Stats from './components/Stats';
import ShadowPanel from './components/shadow/ShadowPanel';
import StudySession from './components/study/StudySession';
import UpdateBanner from './components/UpdateBanner';
import type { Deck, Card, Note, Notebook, Settings as SettingsType, Stats as StatsType } from '../common/types';
import { STORAGE_KEYS } from '../common/types';
import { isNotebooksSeeded, markNotebooksSeeded } from '../common/storage';
import { saveBody as saveNotebookBody } from '../common/notebookStore';
import {
  restoreSampleNotebooks,
  seedSampleNotebooks,
  type SampleSeedDeps,
} from '../common/notebookSamples';
import { uniqueDeckName } from './utils/deckNames';

type Tab = 'decks' | 'notebooks' | 'notes' | 'import' | 'settings' | 'stats' | 'study' | 'shadow' | 'guide';

const HASH_TO_TAB: Record<string, Tab> = {
  '#decks': 'decks',
  '#notebooks': 'notebooks',
  '#notes': 'notes',
  '#import': 'import',
  '#settings': 'settings',
  '#stats': 'stats',
  '#study': 'study',
  '#shadow': 'shadow',
  '#guide': 'guide',
};

function getTabFromHash(): Tab {
  // Shadow uses sub-routes (#shadow:foundation, #shadow:practice). Treat any
  // hash that starts with '#shadow' as the shadow tab; ShadowPanel reads the
  // suffix internally.
  // Notebooks supports a deep link: '#notebooks/<id>' opens the dashboard
  // already focused on that notebook. The id is consumed by NotebooksPanel
  // via getNotebookIdFromHash() below.
  const h = window.location.hash;
  if (h.startsWith('#shadow')) return 'shadow';
  if (h.startsWith('#stats')) return 'stats';
  if (h.startsWith('#notebooks/') || h === '#notebooks') return 'notebooks';
  return HASH_TO_TAB[h] || 'decks';
}

// Parse the optional notebook id from a '#notebooks/<id>' deep link. Returns
// null when the hash has no id (e.g. plain '#notebooks' or another tab) so
// NotebooksPanel can fall back to its default "first notebook" behaviour.
function getNotebookIdFromHash(): string | null {
  const h = window.location.hash;
  const prefix = '#notebooks/';
  if (!h.startsWith(prefix)) return null;
  const id = h.slice(prefix.length).trim();
  return id || null;
}

export default function App() {
  const [activeTab, setActiveTabState] = useState<Tab>(getTabFromHash);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [settings, setSettings] = useState<SettingsType | null>(null);
  const [stats, setStats] = useState<StatsType | null>(null);
  const [loading, setLoading] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [editCardId, setEditCardId] = useState<string | null>(null);
  const [editDeckId, setEditDeckId] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);

  function setActiveTab(tab: Tab) {
    setActiveTabState(tab);
    // For Shadow, only set the bare '#shadow' hash if the user isn't already
    // on a sub-route (foundation/practice); otherwise we'd reset their inner
    // section every time another tab handed back focus.
    if (tab === 'shadow') {
      if (!window.location.hash.startsWith('#shadow')) {
        window.location.hash = '#shadow';
      }
      return;
    }
    // Same idea for Notebooks: a deep link '#notebooks/<id>' should not be
    // collapsed back to bare '#notebooks' when the tab is re-set (e.g. after
    // a pending-import round trip). Only overwrite if we're not already on
    // a notebooks-sub hash.
    if (tab === 'notebooks') {
      if (!window.location.hash.startsWith('#notebooks')) {
        window.location.hash = '#notebooks';
      }
      return;
    }
    window.location.hash = `#${tab}`;
  }

  const checkEditCardRequest = useCallback(async () => {
    try {
      const result = await chrome.storage.local.get(['editCardId', 'editDeckId']);
      if (result.editCardId && result.editDeckId) {
        setActiveTab('decks');
        setEditCardId(result.editCardId);
        setEditDeckId(result.editDeckId);
        await chrome.storage.local.remove(['editCardId', 'editDeckId']);
      }
    } catch (error) {
      console.error('Failed to check edit card request:', error);
    }
  }, []);

  const loadData = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const [decksRes, cardsRes, settingsRes, statsRes, notesRes, notebooksRes] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'get_decks' }),
        chrome.runtime.sendMessage({ type: 'get_cards' }),
        chrome.runtime.sendMessage({ type: 'get_settings' }),
        chrome.runtime.sendMessage({ type: 'get_stats' }),
        chrome.runtime.sendMessage({ type: 'get_notes' }),
        chrome.runtime.sendMessage({ type: 'get_notebooks' }),
      ]);

      if (decksRes.ok) setDecks(decksRes.data || []);
      if (cardsRes.ok) setCards(cardsRes.data || []);
      if (settingsRes.ok) setSettings(settingsRes.data);
      if (statsRes.ok) setStats(statsRes.data);
      if (notesRes.ok) setNotes(notesRes.data || []);
      if (notebooksRes.ok) setNotebooks(notebooksRes.data || []);
    } catch (error) {
      console.error('Failed to load data:', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  // Persistence wiring shared by the auto-seed path (one-shot, runs on
  // mount) and the manual "Restore samples" path (FolderTree menu). Both
  // need the same chrome.runtime + IndexedDB plumbing; we factor it once
  // here so the two flows can never drift.
  const buildSampleSeedDeps = useCallback((): SampleSeedDeps => ({
    isSeeded: () => isNotebooksSeeded(),
    markSeeded: () => markNotebooksSeeded(),
    listNotebooks: async () => {
      const r = await chrome.runtime.sendMessage({ type: 'get_notebooks' });
      return r?.ok ? (r.data ?? []) : [];
    },
    saveNotebook: async (nb) => {
      const r = await chrome.runtime.sendMessage({ type: 'save_notebook', notebook: nb });
      if (!r?.ok) throw new Error(r?.error || 'save_notebook failed');
      return r.data as Notebook;
    },
    saveBody: (id, md) => saveNotebookBody(id, md),
  }), []);

  // One-shot bundled-content seeder. The first time the dashboard mounts on
  // a fresh install (notebooks list empty + no seed flag) we drop a few
  // English-learning samples in so the Notebooks tab is not a blank slate.
  // Any subsequent mount short-circuits inside seedSampleNotebooks().
  const maybeSeedNotebookSamples = useCallback(async () => {
    try {
      const result = await seedSampleNotebooks(buildSampleSeedDeps());
      if (result.seeded > 0) {
        await loadData(false);
      }
    } catch (err) {
      console.warn('[ScrollLearn] notebook sample seeding skipped:', err);
    }
  }, [buildSampleSeedDeps, loadData]);

  // User-triggered restore from the FolderTree menu. Bypasses both gates
  // and skips collisions so re-running never duplicates an existing
  // sample. Returns the per-call counts so the caller can report them.
  const handleRestoreNotebookSamples = useCallback(async (): Promise<{ added: number; skippedCollisions: number }> => {
    const result = await restoreSampleNotebooks(buildSampleSeedDeps());
    if (result.added > 0) {
      await loadData(false);
    }
    return result;
  }, [buildSampleSeedDeps, loadData]);

  // Load initial data
  useEffect(() => {
    void (async () => {
      await loadData();
      await maybeSeedNotebookSamples();
    })();

    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDarkMode(prefersDark);

    if (prefersDark) {
      document.documentElement.classList.add('dark');
    }

    void checkEditCardRequest();

    function onHashChange() {
      setActiveTabState(getTabFromHash());
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [checkEditCardRequest, loadData, maybeSeedNotebookSamples]);

  // Live-sync: when the background writes new notes (or other tracked stores)
  // to chrome.storage, re-fetch silently so the dashboard reflects captures
  // made on other tabs without a manual refresh.
  useEffect(() => {
    const watched: string[] = [
      STORAGE_KEYS.NOTES,
      STORAGE_KEYS.NOTEBOOKS,
      STORAGE_KEYS.CARDS,
      STORAGE_KEYS.DECKS,
      STORAGE_KEYS.STATS,
      STORAGE_KEYS.SETTINGS,
      STORAGE_KEYS.GEMINI_API_USAGE,
    ];
    function onChanged(changes: { [key: string]: chrome.storage.StorageChange }, area: string) {
      if (area !== 'local') return;
      if (!watched.some(k => k in changes)) return;
      void loadData(false);
    }
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [loadData]);

  // Also refresh when the dashboard tab becomes visible again — covers cases
  // where chrome.storage.onChanged fires while the tab was throttled in the
  // background.
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState === 'visible') void loadData(false);
    }
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loadData]);

  function toggleDarkMode() {
    setDarkMode(!darkMode);
    document.documentElement.classList.toggle('dark');
  }

  async function handleSaveDeck(deck: Omit<Deck, 'id' | 'createdAt' | 'updatedAt'> | Deck) {
    const response = await chrome.runtime.sendMessage({ type: 'save_deck', deck });
    if (response.ok) {
      await loadData();
    }
    return response;
  }

  async function handleDeleteDeck(deckId: string) {
    const response = await chrome.runtime.sendMessage({ type: 'delete_deck', deckId });
    if (response.ok) {
      await loadData();
    }
    return response;
  }

  async function handleSaveCard(card: Omit<Card, 'id' | 'due' | 'intervalDays' | 'ease' | 'repetitions' | 'lapses' | 'createdAt' | 'updatedAt'> | Card) {
    const response = await chrome.runtime.sendMessage({ type: 'save_card', card });
    if (response.ok) {
      await loadData();
    }
    return response;
  }

  async function handleDeleteCard(cardId: string) {
    const response = await chrome.runtime.sendMessage({ type: 'delete_card', cardId });
    if (response.ok) {
      await loadData();
    }
    return response;
  }

  // Stable reference so that the auto-save effects inside <Settings> don't
  // re-fire every time App re-renders. App re-renders constantly because the
  // content blocker writes keywordHits to storage on every blocked post, which
  // triggers the storage live-sync below and calls setSettings. Without
  // useCallback, every blocked post would hand <Settings> a fresh onSave
  // function reference, kick the keyword auto-save effect, and produce the
  // SAVING / AUTO-SAVED spam loop the user reported.
  const handleSaveSettings = useCallback(async (newSettings: Partial<SettingsType>) => {
    const response = await chrome.runtime.sendMessage({ type: 'set_settings', settings: newSettings });
    if (response.ok) {
      setSettings(response.data);
    }
    return response;
  }, []);

  async function handleImport(importCards: Card[], deckId: string) {
    const response = await chrome.runtime.sendMessage({ 
      type: 'batch_import', 
      cards: importCards,
      deckId 
    });
    if (response.ok) {
      await loadData();
    }
    return response;
  }

  async function handleSaveNotebook(notebook: Notebook): Promise<Notebook> {
    const response = await chrome.runtime.sendMessage({
      type: 'save_notebook',
      notebook,
    });
    if (response.ok) {
      await loadData(false);
      return response.data as Notebook;
    }
    throw new Error(response.error || 'Failed to save notebook');
  }

  async function handleDeleteNotebook(notebookId: string): Promise<void> {
    const response = await chrome.runtime.sendMessage({
      type: 'delete_notebook',
      notebookId,
    });
    if (response.ok) {
      await loadData(false);
      return;
    }
    throw new Error(response.error || 'Failed to delete notebook');
  }

  async function handleMoveNotebookFolder(fromPath: string, toPath: string): Promise<void> {
    const response = await chrome.runtime.sendMessage({
      type: 'move_notebook_folder',
      fromPath,
      toPath,
    });
    if (response.ok) {
      await loadData(false);
      return;
    }
    throw new Error(response.error || 'Failed to move folder');
  }

  const tabs: { id: Tab; label: string; num: string }[] = [
    { id: 'study',     label: 'Study',             num: '01' },
    { id: 'shadow',    label: 'Practice speaking', num: '02' },
    { id: 'decks',     label: 'Decks',             num: '03' },
    { id: 'notebooks', label: 'Notebooks',         num: '04' },
    { id: 'notes',     label: 'Bookmarks',         num: '05' },
    { id: 'import',    label: 'Import',            num: '06' },
    { id: 'settings',  label: 'Settings',          num: '07' },
    { id: 'stats',     label: 'Statistics',        num: '08' },
    { id: 'guide',     label: 'Guide',             num: '09' },
  ];

  const totalDue = cards.filter(c => c.due <= Date.now()).length;
  const streak = stats?.currentStreak ?? 0;

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--paper)' }}>
        <div className="eyebrow animate-pulse">Loading…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen" style={{ background: 'var(--paper)' }}>
      <UpdateBanner />
      {/* Editorial header */}
      <header
        className="sticky top-0 z-50"
        style={{
          background: 'rgba(245, 241, 235, 0.92)',
          backdropFilter: 'saturate(160%) blur(8px)',
          WebkitBackdropFilter: 'saturate(160%) blur(8px)',
          borderBottom: '1px solid var(--rule)',
        }}
      >
        <div className="max-w-6xl mx-auto" style={{ padding: '24px 24px 0' }}>
          <div className="flex items-start justify-between gap-6">
            {/* Left: mark + display */}
            <div className="flex items-center" style={{ gap: 14 }}>
              <div
                className="flex items-center justify-center"
                style={{ width: 46, height: 46, background: 'var(--ink)', borderRadius: 8, flexShrink: 0 }}
              >
                <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
                  <rect x="14" y="16" width="36" height="3" fill="#FBF8F2" />
                  <rect x="14" y="26" width="28" height="3" fill="#FBF8F2" />
                  <rect x="14" y="36" width="32" height="3" fill="#FBF8F2" />
                  <path d="M 50 12 Q 60 32 50 52" fill="none" stroke="#C96442" strokeWidth="3" strokeLinecap="round" />
                  <circle cx="50" cy="46" r="3" fill="#C96442" />
                </svg>
              </div>
              <div>
                <div className="eyebrow" style={{ fontSize: 11 }}>Scroll · Learn</div>
                <h1 className="display" style={{ fontSize: 30, marginTop: 2, lineHeight: 1 }}>
                  The <span style={{ fontStyle: 'italic', color: 'var(--clay)' }}>quiet</span> feed.
                </h1>
              </div>
            </div>

            {/* Right: meta + actions */}
            <div className="text-right" style={{ paddingTop: 4 }}>
              <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', letterSpacing: '.12em' }}>
                {totalDue > 0 ? `${totalDue} DUE` : 'NOTHING DUE'} · STREAK {streak}
              </div>
              <div className="flex justify-end" style={{ gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  onClick={toggleDarkMode}
                  className="btn btn-ghost"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                  aria-label="Toggle theme"
                >
                  {darkMode ? 'Light' : 'Dark'}
                </button>
                <button
                  type="button"
                  className="btn btn-clay"
                  style={{ padding: '6px 14px', fontSize: 12 }}
                  onClick={() => setActiveTab('study')}
                >
                  Begin study →
                </button>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <nav className="flex" style={{ gap: 28, marginTop: 24 }}>
            {tabs.map(tab => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className="flex items-center"
                  style={{
                    gap: 8,
                    padding: '14px 0',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: active ? '2px solid var(--clay)' : '2px solid transparent',
                    color: active ? 'var(--ink)' : 'var(--ink-3)',
                    fontFamily: "'Inter', system-ui, sans-serif",
                    fontWeight: 500,
                    fontSize: 13,
                    cursor: 'pointer',
                    marginBottom: -1,
                  }}
                >
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      color: active ? 'var(--clay)' : 'var(--ink-4)',
                      letterSpacing: 0,
                    }}
                  >
                    {tab.num}
                  </span>
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto" style={{ padding: '40px 24px 56px' }}>
        {activeTab === 'study' && settings && (
          <StudySession
            decks={decks}
            cards={cards}
            settings={settings}
            onDataChange={() => loadData(false)}
            onSaveSettings={handleSaveSettings}
          />
        )}

        {activeTab === 'decks' && (
          <DeckList
            decks={decks}
            cards={cards}
            stats={stats}
            onSaveDeck={handleSaveDeck}
            onDeleteDeck={handleDeleteDeck}
            onSaveCard={handleSaveCard}
            onDeleteCard={handleDeleteCard}
            activeDeckId={settings?.activeDeckId ?? null}
            onSetActiveDeck={async (deckId) => {
              await handleSaveSettings({ activeDeckId: deckId });
            }}
            editCardId={editCardId}
            editDeckId={editDeckId}
            onEditCardHandled={() => { setEditCardId(null); setEditDeckId(null); }}
            onBeginStudy={() => setActiveTab('study')}
          />
        )}
        
        {activeTab === 'notebooks' && (
          <Suspense
            fallback={
              <div className="eyebrow animate-pulse" style={{ padding: '40px 0', textAlign: 'center' }}>
                Loading notebooks...
              </div>
            }
          >
            <NotebooksPanel
              notebooks={notebooks}
              initialNotebookId={getNotebookIdFromHash()}
              onSaveNotebook={handleSaveNotebook}
              onDeleteNotebook={handleDeleteNotebook}
              onMoveFolder={handleMoveNotebookFolder}
              onRestoreSamples={handleRestoreNotebookSamples}
              onPendingImport={(payload) => {
                const existing = new Set(decks.map(d => d.name));
                setPendingImport({
                  ...payload,
                  deckName: uniqueDeckName(payload.deckName, existing),
                });
                setActiveTab('import');
              }}
            />
          </Suspense>
        )}

        {activeTab === 'notes' && settings && (
          <NotesPanel
            notes={notes}
            settings={settings}
            onRefresh={() => loadData(false)}
            onPendingImport={(payload) => {
              const existing = new Set(decks.map(d => d.name));
              setPendingImport({
                ...payload,
                deckName: uniqueDeckName(payload.deckName, existing),
              });
              setActiveTab('import');
            }}
          />
        )}

        {activeTab === 'import' && (
          <ImportPanel
            decks={decks}
            onImport={handleImport}
            onCreateDeck={handleSaveDeck}
            pendingImport={pendingImport}
            onPendingImportConsumed={() => setPendingImport(null)}
          />
        )}
        
        {activeTab === 'settings' && settings && (
          <Settings
            decks={decks}
            settings={settings}
            onSave={handleSaveSettings}
          />
        )}
        
        {activeTab === 'stats' && stats && (
          <Stats
            stats={stats}
            decks={decks}
            cards={cards}
            notes={notes}
            settings={settings}
          />
        )}

        {activeTab === 'shadow' && (
          <ShadowPanel
            notes={notes}
            enableKokoroLocal={settings?.enableKokoroLocal ?? false}
          />
        )}

        {activeTab === 'guide' && <Guide />}
      </main>
    </div>
  );
}
