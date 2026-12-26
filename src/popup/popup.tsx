/* eslint-disable react-refresh/only-export-components -- popup.tsx is the entry point, not a Vite-HMR module */
import { createRoot } from 'react-dom/client';
import { useState, useEffect, useCallback } from 'react';
import type { Card, Deck, FeedBudgetState, MessengerThemeId, Stats, Settings, UpdateInfo } from '../common/types';import type { BlockedCounts, BlockerHealth } from '../content/blocker';
import { isExtensionHost, isHostAllowed, parseRegexEntry } from '../common/allowlist';
import { isMessengerRoute } from '../common/messengerRoute';
import DeckDropdown from '../dashboard/components/DeckDropdown';
import FocusToday from './FocusToday';
import YouTubeFilter from './YouTubeFilter';
import './popup.css';

interface PopupState {
  stats: Stats | null;
  settings: Settings | null;
  decks: Deck[];
  cardCounts: Record<string, number>;
  dueCounts: Record<string, number>;
  /** Per-deck count of cards with `repetitions > 0` (started, not new). */
  learnedCounts: Record<string, number>;
  totalDue: number;
  currentSite: string;
  loading: boolean;
  blockedCount: number;
  blockedCounts: BlockedCounts | null;
  blockerHealth: BlockerHealth | null;
  updateInfo: UpdateInfo | null;
  /** Active tab is a local file (file://...). */
  isFileUrl: boolean;
  /** Full file:// URL of the active tab, when it's a local file. */
  fileUrl: string;
  /** Active tab is a local PDF (file://....pdf). */
  isLocalPdf: boolean;
  /** Whether the user has granted "Allow access to file URLs". */
  fileAccessAllowed: boolean;
  /** Active tab is Messenger (facebook.com/messages/...). */
  isMessenger: boolean;
  feedBudget: FeedBudgetState | null;
}

/** Promisified wrapper for the callback-style file-scheme access check. */
function getFileSchemeAccess(): Promise<boolean> {
  return new Promise(resolve => {
    try {
      chrome.extension.isAllowedFileSchemeAccess(resolve);
    } catch {
      resolve(false);
    }
  });
}

/** Human-friendly base name from a file:// URL. */
function fileBaseName(fileUrl: string): string {
  try {
    const decoded = decodeURIComponent(fileUrl);
    const path = decoded.split('?')[0].split('#')[0];
    const name = path.split('/').pop();
    return name && name.trim() ? name : decoded;
  } catch {
    return fileUrl;
  }
}

// Shared SVG attributes for every popup button icon: 14px box, no fill,
// currentColor stroke so the icon inherits the button's text color (works
// for both clay and ghost variants).
const ICON_PROPS = {
  width: 14,
  height: 14,
  viewBox: '0 0 18 18',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

function IconStudy() {
  // Stacked flashcards - speaks to "spaced repetition study".
  return (
    <svg {...ICON_PROPS}>
      <rect x="3" y="6.5" width="9" height="7" rx="1.2" />
      <rect x="6" y="3.5" width="9" height="7" rx="1.2" />
    </svg>
  );
}

function IconNotebook() {
  // Open page with lines + spine, evokes a notebook.
  return (
    <svg {...ICON_PROPS}>
      <rect x="3.5" y="3" width="11" height="12" rx="1.2" />
      <path d="M3.5 5h11" />
      <path d="M6 8h6M6 11h6" />
    </svg>
  );
}

function IconDashboard() {
  // 2x2 dashboard tiles.
  return (
    <svg {...ICON_PROPS}>
      <rect x="3"  y="3"  width="5.5" height="5.5" rx="1" />
      <rect x="9.5" y="3"  width="5.5" height="5.5" rx="1" />
      <rect x="3"  y="9.5" width="5.5" height="5.5" rx="1" />
      <rect x="9.5" y="9.5" width="5.5" height="5.5" rx="1" />
    </svg>
  );
}

function IconSidebar() {
  // Frame with a divided right column - suggests a side panel.
  return (
    <svg {...ICON_PROPS}>
      <rect x="3" y="3.5" width="12" height="11" rx="1.2" />
      <path d="M11 3.5v11" />
    </svg>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="toggle-row">
      <span className="label-text">{label}</span>
      <button
        type="button"
        className={'switch' + (checked ? ' on' : '')}
        aria-pressed={checked}
        onClick={onChange}
      />
    </div>
  );
}

function Popup() {
  const [state, setState] = useState<PopupState>({
    stats: null,
    settings: null,
    decks: [],
    cardCounts: {},
    dueCounts: {},
    learnedCounts: {},
    totalDue: 0,
    currentSite: '',
    loading: true,
    blockedCount: 0,
    blockedCounts: null,
    blockerHealth: null,
    updateInfo: null,
    isFileUrl: false,
    fileUrl: '',
    isLocalPdf: false,
    fileAccessAllowed: false,
    isMessenger: false,
    feedBudget: null,
  });

  // Transient feedback for the "save copied text" action on file:// PDFs.
  const [clipboardMsg, setClipboardMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [sampleMsg, setSampleMsg] = useState<{ text: string; ok: boolean } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const url = tab?.url ? new URL(tab.url) : null;
      const currentSite = url?.hostname?.replace(/^(www\.|m\.)/, '') || '';
      const isFileUrl = url?.protocol === 'file:';
      const fileUrl = isFileUrl ? (tab?.url ?? '') : '';
      const isLocalPdf = isFileUrl && /\.pdf$/i.test(url?.pathname ?? '');
      const isMessenger = url ? isMessengerRoute(url.hostname, url.pathname) : false;
      const fileAccessAllowed = await getFileSchemeAccess();

      const [statsResponse, settingsResponse, decksResponse, cardsResponse, updateResponse, feedBudgetResponse] = await Promise.all([
        chrome.runtime.sendMessage({ type: 'get_stats' }),
        chrome.runtime.sendMessage({ type: 'get_settings' }),
        chrome.runtime.sendMessage({ type: 'get_decks' }),
        chrome.runtime.sendMessage({ type: 'get_cards' }),
        chrome.runtime.sendMessage({ type: 'get_update_info' }),
        chrome.runtime.sendMessage({ type: 'get_feed_budget' }),
      ]);

      const cardCounts: Record<string, number> = {};
      const dueCounts: Record<string, number> = {};
      const learnedCounts: Record<string, number> = {};
      let totalDue = 0;
      const now = Date.now();
      if (cardsResponse?.ok && Array.isArray(cardsResponse.data)) {
        for (const card of cardsResponse.data as Card[]) {
          cardCounts[card.deckId] = (cardCounts[card.deckId] ?? 0) + 1;
          if (card.due <= now) {
            dueCounts[card.deckId] = (dueCounts[card.deckId] ?? 0) + 1;
            totalDue += 1;
          }
          if (card.repetitions > 0) {
            learnedCounts[card.deckId] = (learnedCounts[card.deckId] ?? 0) + 1;
          }
        }
      }

      let blockedCount = 0;
      let blockedCounts: BlockedCounts | null = null;
      let blockerHealth: BlockerHealth | null = null;
      if (tab?.id) {
        try {
          const countResponse = await chrome.tabs.sendMessage(tab.id, { type: 'get_blocked_count' });
          blockedCount = countResponse?.count || 0;
          blockedCounts = countResponse?.counts || null;
          blockerHealth = countResponse?.health || null;
        } catch {
          // Content script may not be running on this tab
        }
      }

      setState({
        stats: statsResponse.ok ? statsResponse.data : null,
        settings: settingsResponse.ok ? settingsResponse.data : null,
        decks: decksResponse.ok ? decksResponse.data : [],
        cardCounts,
        dueCounts,
        learnedCounts,
        totalDue,
        currentSite,
        loading: false,
        blockedCount,
        blockedCounts,
        blockerHealth,
        updateInfo: updateResponse?.ok ? updateResponse.data : null,
        isFileUrl,
        fileUrl,
        isLocalPdf,
        fileAccessAllowed,
        isMessenger,
        feedBudget: feedBudgetResponse?.ok ? feedBudgetResponse.data : null,
      });
    } catch (error) {
      console.error('Failed to load popup data:', error);
      setState(prev => ({ ...prev, loading: false }));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot async load via chrome.runtime; no Suspense bridge available
    void loadData();
  }, [loadData]);

  // Trigger a fresh GitHub check on every popup open so the highlight reacts
  // to brand-new releases without waiting for the 6-hour alarm.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'check_for_update' });
        if (cancelled || !res?.ok) return;
        setState(prev => ({ ...prev, updateInfo: res.data }));
      } catch {
        // popup is short-lived; swallow transient errors
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function toggleSite() {
    if (!state.settings || !state.currentSite) return;
    const isEnabled = isSiteEnabled();
    const newSettings = {
      ...state.settings,
      domainSettings: {
        ...state.settings.domainSettings,
        [state.currentSite]: {
          ...state.settings.domainSettings[state.currentSite],
          enabled: !isEnabled,
        },
      },
    };
    // Send only the changed key. The popup's copy of the rest can be old, for
    // example the YouTube channel lists.
    await chrome.runtime.sendMessage({ type: 'set_settings', settings: { domainSettings: newSettings.domainSettings } });
    setState(prev => ({ ...prev, settings: newSettings }));
  }

  function isSiteEnabled(): boolean {
    if (!state.settings || !state.currentSite) return true;
    const domainSettings = state.settings.domainSettings[state.currentSite];
    return domainSettings?.enabled !== false;
  }

  function isNoteCaptureEnabled(): boolean {
    if (!state.settings || !state.currentSite) return false;
    return isHostAllowed(
      state.settings.noteCaptureAllowlist,
      state.currentSite,
      chrome?.runtime?.id ?? null,
      state.settings.noteCaptureAllSites,
    );
  }

  // Whether the current allow decision comes from the global "all sites" flag
  // rather than a per-host entry. Mirrors the regex case: toggling off the
  // per-site switch wouldn't actually disable capture here, so we lock the
  // popup toggle and surface a hint instead.
  function isAllowedByAllSites(): boolean {
    return state.settings?.noteCaptureAllSites === true;
  }

  // Whether the current site is allowlisted via a regex entry rather than a
  // plain hostname. The popup toggle only flips plain entries — toggling off a
  // regex match would silently remove a user's pattern, so we surface a hint
  // and disable the toggle in that case.
  function isAllowlistedByRegex(): boolean {
    if (!state.settings || !state.currentSite) return false;
    for (const entry of state.settings.noteCaptureAllowlist) {
      const re = parseRegexEntry(entry.trim());
      if (!re) continue;
      try {
        if (new RegExp(re.source, re.flags).test(state.currentSite)) return true;
      } catch {
        // ignore bad regex
      }
    }
    return false;
  }

  // True when the active tab is one of this extension's own pages (dashboard,
  // sidebar, etc.). These are implicitly allowlisted by isHostAllowed so the
  // user never has to add the volatile extension id by hand; we mirror that
  // here to disable the toggle and show a friendly hint instead of letting
  // the user pollute the stored list with a one-off id.
  function isOwnExtensionPage(): boolean {
    return isExtensionHost(state.currentSite, chrome?.runtime?.id ?? null);
  }

  async function toggleNoteCapture() {
    if (!state.settings || !state.currentSite) return;
    if (isAllowedByAllSites()) return;
    if (isAllowlistedByRegex()) return;
    if (isOwnExtensionPage()) return;

    const host = state.currentSite;
    const current = state.settings.noteCaptureAllowlist;
    const enabled = current.some(e => e.trim().toLowerCase() === host);
    const next = enabled
      ? current.filter(e => e.trim().toLowerCase() !== host)
      : [...current, host];

    const response = await chrome.runtime.sendMessage({
      type: 'set_settings',
      settings: { noteCaptureAllowlist: next },
    });
    if (response?.ok) setState(prev => ({ ...prev, settings: response.data }));
  }

  function openExtensionSettings() {
    // Lands on this extension's card in chrome://extensions where the
    // "Allow access to file URLs" toggle lives (it can't be flipped by script).
    chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
    window.close();
  }

  function openPdfViewer() {
    if (!state.fileUrl) return;
    const viewerUrl =
      chrome.runtime.getURL('src/pdfviewer/pdfviewer.html') +
      '?src=' +
      encodeURIComponent(state.fileUrl);
    chrome.tabs.create({ url: viewerUrl });
    window.close();
  }

  // Fallback capture for scanned PDFs read in Chrome's native viewer: Chrome
  // OCRs the page so text can be selected + copied there, but its out-of-process
  // <embed> hides that selection from our scripts. So we read whatever the user
  // just copied (Cmd/Ctrl+C) and save it as a bookmark. Needs the clipboardRead
  // permission; the popup click is the required user gesture.
  async function saveClipboardAsBookmark() {
    try {
      const raw = await navigator.clipboard.readText();
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text) {
        setClipboardMsg({ text: 'Clipboard is empty - copy some text first', ok: false });
        return;
      }
      const note = {
        text,
        url: state.fileUrl || '',
        pageTitle: state.fileUrl ? fileBaseName(state.fileUrl) : 'Local PDF',
        domain: '',
      };
      const res = await chrome.runtime.sendMessage({ type: 'save_note', note });
      if (res?.ok) {
        setClipboardMsg({ text: 'Saved to bookmarks', ok: true });
      } else {
        setClipboardMsg({ text: `Save failed: ${res?.error ?? 'unknown'}`, ok: false });
      }
    } catch (err) {
      console.warn('[ScrollLearn:popup] clipboard read failed:', err);
      setClipboardMsg({ text: 'Could not read clipboard', ok: false });
    }
  }

  async function toggleLocalFileCapture() {
    if (!state.settings) return;
    const next = !state.settings.noteCaptureLocalFiles;
    const response = await chrome.runtime.sendMessage({
      type: 'set_settings',
      settings: { noteCaptureLocalFiles: next },
    });
    if (response?.ok) setState(prev => ({ ...prev, settings: response.data }));
  }

  function openDashboard() {
    const page = state.settings?.dashboardStartPage;
    if (page) chrome.tabs.create({ url: chrome.runtime.getURL(`index.html#${page}`) });
    else chrome.runtime.openOptionsPage();
  }
  function openStudy()     { chrome.tabs.create({ url: chrome.runtime.getURL('index.html#study') }); }
  function openGuide()     { chrome.tabs.create({ url: chrome.runtime.getURL('index.html#guide') }); }
  function openNotebooks() { chrome.tabs.create({ url: chrome.runtime.getURL('index.html#notebooks') }); }

  async function openSidebar() {
    // chrome.sidePanel.open() must be called from a user gesture. The popup's
    // click counts, so we route through the background which knows the active
    // tab to bind the panel to.
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id != null) {
        await chrome.sidePanel.setOptions({
          tabId: tab.id,
          path: 'src/sidebar/sidebar.html',
          enabled: true,
        });
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      }
    } catch (err) {
      console.warn('[ScrollLearn:popup] open sidebar failed:', err);
    }
  }

  // A sanitized copy of one feed post lets the user report a Facebook layout
  // change without sharing names, links or images.
  async function copyBlockerSample() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const res = tab?.id
      ? await chrome.tabs.sendMessage(tab.id, { type: 'get_blocker_sample' }).catch(() => null)
      : null;
    const sample: string | undefined = res?.sample;
    if (!sample) {
      setSampleMsg({ text: 'No feed post found - scroll the feed first', ok: false });
      return;
    }
    const copied = await navigator.clipboard.writeText(sample).then(() => true, () => false);
    setSampleMsg(copied
      ? { text: 'Sample copied', ok: true }
      : { text: 'Could not copy to the clipboard', ok: false });
  }

  async function toggleBlockingSetting(key: keyof Settings) {
    if (!state.settings) return;
    const newSettings = { ...state.settings, [key]: !state.settings[key] };
    const response = await chrome.runtime.sendMessage({
      type: 'set_settings',
      settings: { [key]: newSettings[key] },
    });
    if (response.ok) setState(prev => ({ ...prev, settings: response.data }));
  }

  async function setMessengerTheme(theme: MessengerThemeId) {
    if (!state.settings || state.settings.messengerTheme === theme) return;
    const response = await chrome.runtime.sendMessage({
      type: 'set_settings',
      settings: { messengerTheme: theme },
    });
    if (response?.ok) setState(prev => ({ ...prev, settings: response.data }));
  }

  async function setActiveDeck(deckId: string | null) {
    const response = await chrome.runtime.sendMessage({
      type: 'set_settings',
      settings: { activeDeckId: deckId },
    });
    if (response.ok) setState(prev => ({ ...prev, settings: response.data }));
  }

  if (state.loading) {
    return (
      <div className="popup-container">
        <div className="loading">
          <div className="spinner" />
        </div>
      </div>
    );
  }

  const { stats, settings, currentSite, decks, cardCounts, dueCounts, learnedCounts, totalDue, blockedCount, blockedCounts, blockerHealth, updateInfo, isFileUrl, fileUrl, isLocalPdf, fileAccessAllowed, isMessenger, feedBudget } = state;
  const localFileCaptureOn = settings?.noteCaptureLocalFiles !== false;
  const updateAvailable = !!updateInfo?.updateAvailable;
  const currentVersion = chrome.runtime.getManifest().version;
  const versionLabel = updateAvailable && updateInfo?.latestVersion
    ? `v${currentVersion} → v${updateInfo.latestVersion}`
    : `v${currentVersion}`;
  const versionTitle = updateAvailable
    ? `Update available: v${updateInfo?.latestVersion}. Click to open the dashboard.`
    : 'Extension version';
  const siteEnabled = isSiteEnabled();
  const noteCaptureOn = isNoteCaptureEnabled();
  const noteCaptureAllSitesOn = isAllowedByAllSites();
  const noteCaptureLockedByRegex = isAllowlistedByRegex();
  const isOwnExtension = isOwnExtensionPage();
  // The current tab's hostname on a chrome-extension:// URL is the volatile
  // extension id; surface a friendly label in the popup chrome instead so
  // the user never sees a 32-char gibberish hostname.
  const displaySite = isFileUrl
    ? fileBaseName(fileUrl)
    : isOwnExtension ? 'this extension' : currentSite;
  const isFacebook = currentSite.includes('facebook');
  const isYouTube = currentSite.includes('youtube');
  const isInstagram = currentSite.includes('instagram');
  const isSocialSite = isFacebook || isYouTube || isInstagram;

  // Blocked breakdown ordered for grid. AI rows only appear when the AI
  // quality filter is enabled so the grid stays compact for users who only
  // run the platform-level filters.
  const blockKeys: Array<{ key: keyof BlockedCounts; label: string }> = [
    { key: 'reels', label: 'Reels' },
    { key: 'shorts', label: 'Shorts' },
    { key: 'sponsored', label: 'Sponsored' },
    { key: 'suggested', label: 'Suggested' },
    { key: 'strangers', label: 'Strangers' },
  ];
  const aiFilter = settings?.aiQualityFilter;
  if (aiFilter?.enabled) {
    if (aiFilter.hideAiSlop)     blockKeys.push({ key: 'ai_slop',        label: 'AI slop' });
    if (aiFilter.hideSpam)       blockKeys.push({ key: 'ai_spam',        label: 'AI spam' });
    if (aiFilter.hideSalesAds)   blockKeys.push({ key: 'ai_sales',       label: 'AI sales' });
    if (aiFilter.hideLowQuality) blockKeys.push({ key: 'ai_low_quality', label: 'AI low-qual' });
    if (aiFilter.extraInstructions.trim()) {
      blockKeys.push({ key: 'ai_custom', label: 'AI custom' });
    }
  }

  return (
    <div className="popup-container">
      {/* Header — block-S monogram + serif title + status dot */}
      <header className="popup-header">
        <div className="popup-mark" aria-label="Scroll Learn">
          <svg width="22" height="22" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="14" y="16" width="36" height="3" fill="#FBF8F2" />
            <rect x="14" y="26" width="28" height="3" fill="#FBF8F2" />
            <rect x="14" y="36" width="32" height="3" fill="#FBF8F2" />
            <path d="M 50 12 Q 60 32 50 52" fill="none" stroke="#C96442" strokeWidth="3" strokeLinecap="round" />
            <circle cx="50" cy="46" r="3" fill="#C96442" />
          </svg>
        </div>
        <div className="popup-title">
          <h1>Scroll Learn</h1>
          <p>Reclaim your attention from the algorithm</p>
          {updateAvailable ? (
            <button
              type="button"
              className="popup-version popup-version-update"
              title={versionTitle}
              onClick={openDashboard}
            >
              <span className="popup-version-dot" aria-hidden />
              {versionLabel}
            </button>
          ) : (
            <span className="popup-version" title={versionTitle}>{versionLabel}</span>
          )}
        </div>
        <button
          type="button"
          className="popup-help"
          onClick={openGuide}
          title="Open the user guide"
          aria-label="Open the user guide"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="8" cy="8" r="6.25" />
            <path d="M6.4 6.2a1.6 1.6 0 1 1 2.6 1.3c-.7.45-1 .9-1 1.5" />
            <circle cx="8" cy="11.4" r="0.55" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <div className={'status-dot' + (!siteEnabled ? ' disabled' : '')} title={siteEnabled ? 'Active' : 'Paused on this site'} />
      </header>

      {/* Quick actions — moved to the top */}
      <div className="actions-grid actions-grid-top">
        <button className="btn btn-clay" type="button" onClick={openStudy}>
          <IconStudy /> Study now
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={openNotebooks}
          title="Open the Notebooks tab in the dashboard"
        >
          <IconNotebook /> New notebook
        </button>
      </div>
      <div className="actions-grid actions-grid-secondary">
        <button className="btn btn-ghost" type="button" onClick={openDashboard}>
          <IconDashboard /> Dashboard
        </button>
        <button
          className="btn btn-ghost"
          type="button"
          onClick={openSidebar}
          title="Open quizzes, bookmarks, and chat in a Chrome side panel"
        >
          <IconSidebar /> Open sidebar
        </button>
      </div>

      {/* Headline numbers — cards due / day streak */}
      <div className="numbers-row">
        <div className="number-cell">
          <div className={'num' + (totalDue === 0 ? ' muted' : '')}>{totalDue}</div>
          <div className="eyebrow label">Cards due</div>
        </div>
        <div className="number-cell">
          <div className={'num' + ((stats?.currentStreak ?? 0) === 0 ? ' muted' : '')}>{stats?.currentStreak ?? 0}</div>
          <div className="eyebrow label">Day streak</div>
        </div>
      </div>

      {/* Sub stats */}
      <div className="sub-stats">
        <div>
          <div className="eyebrow label">Reviews</div>
          <div className="value">{stats?.totalReviews ?? 0}</div>
        </div>
        <div>
          <div className="eyebrow label">Accuracy</div>
          <div className="value">
            {stats?.averageAccuracy ? Math.round(stats.averageAccuracy * 100) : 0}
            <span className="pct">%</span>
          </div>
        </div>
      </div>

      {state.settings && (
        <FocusToday
          settings={state.settings}
          onSettings={next => setState(prev => ({ ...prev, settings: next }))}
        />
      )}

      {/* This site — always rendered to match the design */}
      <section className="section">
        <div className="section-head">
          <span className="eyebrow">This site</span>
          <span className="url">{displaySite || '—'}</span>
        </div>
        {isFileUrl ? (
          <>
            {!fileAccessAllowed ? (
              <div className="site-row">
                <div>
                  <div className="head">File access needed</div>
                  <div className="sub">
                    Turn on <span className="mono" style={{ fontSize: 11 }}>Allow access to file URLs</span> so ScrollLearn can read local files.
                  </div>
                </div>
                <button type="button" className="btn btn-clay" onClick={openExtensionSettings}>
                  Enable
                </button>
              </div>
            ) : isLocalPdf ? (
              <>
                <div className="site-row">
                  <div>
                    <div className="head">Local PDF</div>
                    <div className="sub">Open in ScrollLearn's viewer to select and capture text (scanned pages are OCR'd).</div>
                  </div>
                  <button type="button" className="btn btn-clay" onClick={openPdfViewer}>
                    Open viewer
                  </button>
                </div>
                <div className="site-row">
                  <div>
                    <div className="head">Save copied text</div>
                    <div className="sub">
                      {clipboardMsg
                        ? <span style={{ color: clipboardMsg.ok ? 'var(--good, #16a34a)' : 'var(--bad, #dc2626)' }}>{clipboardMsg.text}</span>
                        : <>In Chrome's viewer, select + copy, then save it here as a bookmark.</>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost" onClick={saveClipboardAsBookmark}>
                    Save
                  </button>
                </div>
              </>
            ) : (
              <div className="site-row">
                <div>
                  <div className="head">{localFileCaptureOn ? 'Capturing on this file' : 'Local file capture off'}</div>
                  <div className="sub">
                    Hold <span className="mono" style={{ fontSize: 11 }}>Option/Alt</span> and hover to pluck text.
                  </div>
                </div>
              </div>
            )}
            {fileAccessAllowed && (
              <div className="site-row">
                <div>
                  <div className="head">Capture on local files</div>
                  <div className="sub">Applies to all local file pages and the PDF viewer.</div>
                </div>
                <button
                  type="button"
                  className={'switch' + (localFileCaptureOn ? ' on' : '')}
                  aria-pressed={localFileCaptureOn}
                  onClick={toggleLocalFileCapture}
                  title={localFileCaptureOn ? 'Stop capturing on local files' : 'Capture on local files'}
                />
              </div>
            )}
          </>
        ) : (
          <>
            {isSocialSite ? (
              <div className="site-row">
                <div>
                  <div className="head">{siteEnabled ? 'Quizzes enabled' : 'Quizzes paused'}</div>
                  <div className="sub">
                    Every {settings?.showAfterNPosts ?? 5} posts
                    {settings?.pauseMinutesAfterQuiz ? ` · pause ${settings.pauseMinutesAfterQuiz} m` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  className={'switch' + (siteEnabled ? ' on' : '')}
                  aria-pressed={siteEnabled}
                  onClick={toggleSite}
                />
              </div>
            ) : (
              <div className="site-row">
                <div>
                  <div className="head" style={{ color: 'var(--ink-3)' }}>Not a feed site</div>
                  <div className="sub">Quizzes inject on Facebook, YouTube, and Instagram.</div>
                </div>
                <button type="button" className="switch" aria-pressed="false" disabled />
              </div>
            )}
            <div className="site-row">
              <div>
                <div className="head">{noteCaptureOn ? 'Capturing bookmarks' : 'Bookmark capture off'}</div>
                <div className="sub">
                  {isOwnExtension
                    ? 'Always allowlisted — no setup needed on this extension.'
                    : noteCaptureAllSitesOn
                      ? 'Enabled on all sites — turn off in Settings.'
                      : noteCaptureLockedByRegex
                        ? 'Allowlisted by a regex pattern — manage in Settings.'
                        : currentSite
                          ? <>Hold <span className="mono" style={{ fontSize: 11 }}>Option/Alt</span> and hover to pluck text.</>
                          : 'Open a tab to enable.'}
                </div>
              </div>
              <button
                type="button"
                className={'switch' + (noteCaptureOn ? ' on' : '')}
                aria-pressed={noteCaptureOn}
                onClick={toggleNoteCapture}
                disabled={!currentSite || noteCaptureAllSitesOn || noteCaptureLockedByRegex || isOwnExtension}
                title={isOwnExtension
                  ? 'This extension\'s own pages are always allowlisted'
                  : noteCaptureAllSitesOn
                    ? '"Enable on all sites" is on - turn it off in Settings to manage per-host'
                    : noteCaptureLockedByRegex
                      ? 'Manage regex allowlist in the dashboard Settings'
                      : noteCaptureOn
                        ? `Stop capturing bookmarks on ${currentSite}`
                        : `Capture bookmarks on ${currentSite}`}
              />
            </div>
          </>
        )}
      </section>

      {/* Messenger look -- only on facebook.com/messages, where it applies. */}
      {isMessenger && settings && (
        <section className="section">
          <div className="section-head">
            <span className="eyebrow">Messenger</span>
            <span className="url">chats only</span>
          </div>
          <div className="site-row">
            <div>
              <div className="head">Focus mode</div>
              <div className="sub">Hide the Facebook top bar and notifications.</div>
            </div>
            <button
              type="button"
              className={'switch' + (settings.messengerFocusMode ? ' on' : '')}
              aria-pressed={settings.messengerFocusMode}
              aria-label="Messenger focus mode"
              onClick={() => toggleBlockingSetting('messengerFocusMode')}
            />
          </div>
          <div className="site-row" style={{ marginTop: 12 }}>
            <div>
              <div className="head">Hide chat list</div>
              <div className="sub">Only the open chat stays. Use the edge handle to bring it back.</div>
            </div>
            <button
              type="button"
              className={'switch' + (settings.messengerHideChatList ? ' on' : '')}
              aria-pressed={settings.messengerHideChatList}
              aria-label="Hide Messenger chat list"
              onClick={() => toggleBlockingSetting('messengerHideChatList')}
            />
          </div>
          <div className="site-row" style={{ marginTop: 12 }}>
            <div>
              <div className="head">Theme</div>
              <div className="sub">Zalo from fMess. CLI: a text-only terminal.</div>
            </div>
            <div className="seg" role="radiogroup" aria-label="Messenger theme">
              {([
                { id: 'default', label: 'Default' },
                { id: 'zalo', label: 'Zalo' },
                { id: 'cli', label: 'CLI' },
              ] as const).map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={settings.messengerTheme === opt.id}
                  className={'seg-btn' + (settings.messengerTheme === opt.id ? ' on' : '')}
                  onClick={() => setMessengerTheme(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {isYouTube && settings && (
        <YouTubeFilter
          settings={settings}
          onSettings={next => setState(prev => ({ ...prev, settings: next }))}
        />
      )}

      {/* Active deck */}
      <section className="section">
        <div className="section-head">
          <span className="eyebrow">Active deck</span>
        </div>
        {decks.length > 0 ? (
          <DeckDropdown
            decks={decks}
            activeDeckId={settings?.activeDeckId ?? ''}
            totalDue={totalDue}
            dueByDeck={new Map(Object.entries(dueCounts))}
            cardCountByDeck={new Map(Object.entries(cardCounts))}
            progressByDeck={new Map(
              Object.entries(cardCounts).map(([deckId, total]) => [
                deckId,
                { learned: learnedCounts[deckId] ?? 0, total },
              ])
            )}
            allLabel="Auto-select"
            allHint="Most overdue deck is chosen for you"
            variant="rich"
            onChange={id => setActiveDeck(id || null)}
          />
        ) : (
          <div className="deck-card">
            <div>
              <div className="name" style={{ color: 'var(--ink-3)' }}>Auto-select</div>
              <div className="meta">No decks yet — import some to begin</div>
            </div>
          </div>
        )}
      </section>

      {/* Hidden today / Content blocking — always rendered */}
      {settings && (
        <section className="section">
          <div className="block-head">
            <span className="eyebrow">Hidden today</span>
            <span className="block-total">
              {blockedCount}
              <span className="unit">blocked</span>
            </span>
          </div>

          <div className="block-grid">
            {blockKeys.map(({ key, label }) => {
              const n = (blockedCounts?.[key] as number | undefined) ?? 0;
              return (
                <div key={key} className={'block-cell' + (n > 0 ? ' on' : '')}>
                  <div className="k">{label}</div>
                  <div className="n">{n}</div>
                </div>
              );
            })}
          </div>

          {isFacebook && (
            <>
              <ToggleRow label="Reels"            checked={settings.hideFacebookReels}     onChange={() => toggleBlockingSetting('hideFacebookReels')} />
              <ToggleRow label="Sponsored"        checked={settings.hideFacebookSponsored} onChange={() => toggleBlockingSetting('hideFacebookSponsored')} />
              <ToggleRow label="Suggested"        checked={settings.hideFacebookSuggested} onChange={() => toggleBlockingSetting('hideFacebookSuggested')} />
              <ToggleRow label="Strangers' posts" checked={settings.hideFacebookStrangers} onChange={() => toggleBlockingSetting('hideFacebookStrangers')} />
              <ToggleRow label="Learn ads from feed data" checked={settings.blockerNetworkSignals} onChange={() => toggleBlockingSetting('blockerNetworkSignals')} />
              <ToggleRow label="Copy buttons on posts (debug)" checked={settings.blockerDebugCopyButtons} onChange={() => toggleBlockingSetting('blockerDebugCopyButtons')} />
              {settings.feedLimitEnabled && feedBudget && (
                <div className="toggle-row">
                  <span className="label-text">News Feed limit</span>
                  <span
                    className="mono"
                    style={{ fontSize: 11.5, color: feedBudget.lockedUntil !== null ? 'var(--bad, #dc2626)' : 'var(--ink-3)' }}
                  >
                    {feedBudget.lockedUntil !== null
                      ? <>Paused until {new Date(feedBudget.lockedUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</>
                      : <>{Math.floor(feedBudget.usedMs / 60_000)} / {settings.feedLimitMinutes} min</>}
                  </span>
                </div>
              )}
              {settings.hideFacebookSponsored && (blockerHealth?.verdict === 'dom-outdated' || blockerHealth?.verdict === 'maybe-outdated') && (
                <div className="site-row">
                  <div>
                    <div className="head">Ad detection may be outdated</div>
                    <div className="sub">
                      {sampleMsg
                        ? <span style={{ color: sampleMsg.ok ? 'var(--good, #16a34a)' : 'var(--bad, #dc2626)' }}>{sampleMsg.text}</span>
                        : blockerHealth.verdict === 'dom-outdated'
                          ? <>Facebook sent ads that ScrollLearn could not find on the page.</>
                          : <>No ads found after {blockerHealth.unitsSeen} posts. Facebook may have changed its layout.</>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-ghost" onClick={copyBlockerSample}>
                    Copy sample
                  </button>
                </div>
              )}
            </>
          )}
          {isInstagram && (
            <>
              <ToggleRow label="Reels"            checked={settings.hideInstagramReels}     onChange={() => toggleBlockingSetting('hideInstagramReels')} />
              <ToggleRow label="Sponsored"        checked={settings.hideInstagramSponsored} onChange={() => toggleBlockingSetting('hideInstagramSponsored')} />
              <ToggleRow label="Suggested"        checked={settings.hideInstagramSuggested} onChange={() => toggleBlockingSetting('hideInstagramSuggested')} />
              <ToggleRow label="Strangers' posts" checked={settings.hideInstagramStrangers} onChange={() => toggleBlockingSetting('hideInstagramStrangers')} />
            </>
          )}
          {isYouTube && (
            <>
              <ToggleRow label="Shorts" checked={settings.hideYouTubeShorts} onChange={() => toggleBlockingSetting('hideYouTubeShorts')} />
              <ToggleRow label="Playables" checked={settings.hideYouTubePlayables} onChange={() => toggleBlockingSetting('hideYouTubePlayables')} />
            </>
          )}
          {!isSocialSite && (
            <div className="mono" style={{ fontSize: 10.5, color: 'var(--ink-4)', letterSpacing: '.06em', marginTop: 4 }}>
              Per-site toggles appear when this popup is open on a feed site.
            </div>
          )}
        </section>
      )}

      {/* Quick actions — pair (the design's only bottom action) */}
    </div>
  );
}

const container = document.getElementById('popup-root');
if (container) {
  const root = createRoot(container);
  root.render(<Popup />);
}
