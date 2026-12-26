// Card Types
export type CardKind = 'mcq-single' | 'mcq-multi' | 'text' | 'cloze' | 'audio';

export type Grade = 0 | 1 | 2 | 3;

export interface Card {
  id: string;
  deckId: string;
  deckName?: string; // Populated when fetched for quiz
  kind: CardKind;
  front: string;
  back: string;
  backExtra?: string; // Optional rich, reveal-only content (markdown-lite)
  options?: string[];
  correct?: number | number[]; // Index(es) for MCQ
  canonicalAnswers?: string[]; // Acceptable text answers
  acceptedRegex?: string; // Optional regex for text matching
  mediaUrl?: string; // Audio URL for audio cards
  tags?: string[];
  
  // SM-2 Scheduling Fields
  due: number; // Unix timestamp in ms
  intervalDays: number;
  ease: number; // Default 2.5
  repetitions: number;
  lapses: number;
  
  // Metadata
  createdAt: number;
  updatedAt: number;
}

export interface Deck {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
}

// Settings Types
export interface DomainSettings {
  enabled: boolean;
  customSelectors?: string[];
}

export interface FuzzyThresholds {
  exact: number; // Score for exact match (default: grade 3)
  high: number;  // >= this for grade 3 (default: 1.0)
  medium: number; // >= this for grade 2 (default: 1.0)
  low: number;   // >= this for grade 1 (default: 1.0)
}

export type TranslateDirection = 'auto' | 'en->vi' | 'vi->en';

// A user-defined topic bucket for keyword filtering. `keywords` are the
// literal strings the content blocker matches (whole-word, case-insensitive,
// see matchedKeyword in src/content/blocker.ts). `enabled: false` hides the
// group's keywords from the live block list without losing them. `id` is
// stable across renames so storage references survive a label change.
export interface KeywordGroup {
  id: string;
  label: string;
  enabled: boolean;
  keywords: string[];
}

// Flatten the user's groups into the deduped, ordered list the content
// blocker actually scans against. Disabled groups contribute nothing. Order
// follows group order; within a group, keyword order is preserved; later
// duplicates are dropped (case-insensitive). `blockedKeywords` on Settings
// is a denormalized cache of this function so the content script keeps
// reading one flat field instead of walking groups.
export function flattenEnabledKeywords(groups: KeywordGroup[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const g of groups) {
    if (!g.enabled) continue;
    for (const kw of g.keywords) {
      const key = kw.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(kw);
    }
  }
  return out;
}

export type MessengerThemeId = 'default' | 'zalo' | 'cli';

// How the paused Facebook home feed looks: a fixed notice panel with one
// quiz, or a scrollable feed of quiz posts in place of the real feed.
export type FeedPauseStyle = 'panel' | 'feed';

// Focus check-in: every browsed domain falls in exactly one category.
export type FocusCategory = 'distracting' | 'work' | 'neutral';

// Local clock range, "HH:MM". A range with from > to wraps over midnight.
export interface FocusTimeRange {
  from: string;
  to: string;
}

// A domain gets a different category inside a daily time range, for example
// a chat site is Work from 09:00 to 18:00.
export interface FocusTimeRule extends FocusTimeRange {
  domain: string;
  category: FocusCategory;
}

export const FOCUS_INTERVALS = [5, 10, 15, 20, 30, 60] as const;

export const DEFAULT_FOCUS_DISTRACTING_DOMAINS = [
  'youtube.com',
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'x.com',
  'reddit.com',
];

// Redaction rules for stored page titles. 'domain' and 'url' hide the whole
// title as "[hidden]"; 'title' is a regular expression whose matches become
// `replacement` (default "[redacted]").
export type FocusTitleRuleKind = 'domain' | 'url' | 'title';

export interface FocusTitleRule {
  id: string;
  kind: FocusTitleRuleKind;
  pattern: string;
  replacement?: string;
  enabled: boolean;
}

export const DEFAULT_FOCUS_TITLE_RULES: FocusTitleRule[] = [
  { id: 'default-gmail', kind: 'domain', pattern: 'mail.google.com', enabled: true },
  { id: 'default-outlook-office', kind: 'domain', pattern: 'outlook.office.com', enabled: true },
  { id: 'default-outlook-live', kind: 'domain', pattern: 'outlook.live.com', enabled: true },
  {
    id: 'default-email',
    kind: 'title',
    pattern: '[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}',
    enabled: true,
  },
  { id: 'default-long-number', kind: 'title', pattern: '\\d{6,}', enabled: true },
  { id: 'default-google-search', kind: 'title', pattern: '^.* - Google Search$', replacement: 'Google Search', enabled: true },
];

// A YouTube channel in the block or allow list. Every field is optional
// because surfaces differ in what they show: related-video cards carry only
// the name, search cards also the handle, the watch page all three.
export interface YtChannelRule {
  id?: string; // "UC..."
  handle?: string; // Stored with the leading "@", percent-decoded
  name?: string; // As displayed
}

export type YtChannelList = 'blocked' | 'allowed' | 'none';

// Letters that French, Portuguese and English do not use: a-breve, d-stroke,
// o-horn, u-horn and the Vietnamese tone-mark block.
export const DEFAULT_YT_TITLE_PATTERN = '[\u0103\u0111\u01A1\u01B0\\u1EA0-\\u1EF9]';

// Channel names are short, so they also accept a, e and o with circumflex.
// This finds more channels, at the cost of some French or Portuguese names
// that the allow list has to correct.
export const DEFAULT_YT_CHANNEL_PATTERN =
  '[\u0103\u00E2\u0111\u00EA\u00F4\u01A1\u01B0\\u1EA0-\\u1EF9]';

// Unaccented Vietnamese phrases. Two-word phrases where one word alone could
// be English or a name. "vietnam" is left out: English videos use it.
export const DEFAULT_YT_KEYWORDS: string[] = [
  'vietsub',
  'thuyet minh',
  'long tieng',
  'tin tuc',
  'tin nong',
  'thoi su',
  'phim hay',
  'phim bo',
  'phim le',
  'review phim',
  'tap cuoi',
  'tron bo',
  'nhac tre',
  'nhac vang',
  'nhac song',
  'lien khuc',
  'cai luong',
  'truyen ma',
  'bong da',
  'giai tri',
  'thieu nhi',
  'tieng viet',
  'mon ngon',
  'du lich',
];

export type IpaPlanPace = 'quick' | 'average' | 'careful';

// Inputs of the IPA path finish-date planner (Foundation > Path).
export interface IpaPlanSettings {
  minutesPerDay: number;
  daysPerWeek: number;
  pace: IpaPlanPace;
  includeSpeaking: boolean;
}

export const DEFAULT_IPA_PLAN: IpaPlanSettings = {
  minutesPerDay: 20,
  daysPerWeek: 5,
  pace: 'average',
  includeSpeaking: true,
};

export interface Settings {
  showAfterNPosts: number; // Default 5
  pauseMinutesAfterQuiz: number; // Default 0
  activeDeckId: string | null; // Deck currently prioritized for quizzes
  eliminateChars: string; // Default ".,!?()'\""
  lowercaseNormalization: boolean; // Default true
  domainSettings: Record<string, DomainSettings>;
  fuzzyThresholds: FuzzyThresholds;
  enableKeyboardShortcuts: boolean; // Default true
  showKeyboardHints: boolean; // Default true
  allowSkip: boolean; // Default true - allows users to skip cards
  hideFacebookReels: boolean;
  hideFacebookSponsored: boolean;
  hideFacebookSuggested: boolean;
  hideInstagramReels: boolean;
  hideInstagramSponsored: boolean;
  hideInstagramSuggested: boolean;
  hideYouTubeShorts: boolean;
  hideYouTubePlayables: boolean;
  hideFacebookStrangers: boolean;
  hideInstagramStrangers: boolean;
  hideByKeyword: boolean;
  // Use advertiser names read from Facebook's GraphQL feed data as an ad
  // signal. Kill switch for the page-world network tap.
  blockerNetworkSignals: boolean;
  // Debug aid: a "Copy post" bar on every visible Facebook post, so a missed
  // ad can be reported as a sanitized fixture.
  blockerDebugCopyButtons: boolean;
  // Pages where the content blocker should NOT run. Each entry matches against
  // the page's `host + pathname` (lowercased). Three forms are accepted:
  //   - Plain host with no slash, e.g. `facebook.com` -> exact host match.
  //   - Host + path prefix, e.g. `facebook.com/messages` -> startsWith match.
  //   - JS regex literal `/pattern/flags` -> tested against `host+pathname`.
  // Used to keep the blocker out of pages that look like a feed but are not
  // (Facebook Messenger at facebook.com/messages, etc.).
  blockerIgnoredUrls: string[];
  // YouTube "English only" filter. Off by default, because it hides videos
  // that other users of the extension want to see. Flat keys, because
  // storage.getSettings merges defaults only at the top level.
  ytEnglishOnly: boolean;
  ytTitlePattern: string; // Regex source; an invalid one falls back to the default
  ytChannelPattern: string;
  ytVietnameseKeywords: string[];
  ytBlockedChannels: YtChannelRule[]; // Change through yt_set_channel_rule outside Settings
  ytAllowedChannels: YtChannelRule[];
  ytWatchCover: boolean; // Cover the player when a Vietnamese video opens
  ytFilterDebug: boolean;
  // Messenger (facebook.com/messages). Independent of the blocker, which is
  // ignored on Messenger by default via blockerIgnoredUrls.
  messengerFocusMode: boolean; // Hide Facebook's top bar inside the chats
  messengerTheme: MessengerThemeId;
  messengerHideChatList: boolean; // Collapse the chat list so only the open chat shows
  // Facebook home feed time limit. After feedLimitMinutes of active time on
  // the home feed, the feed locks for feedPauseHours in every tab. There is
  // no early unlock; turning feedLimitEnabled off is the only way out.
  feedLimitEnabled: boolean;
  feedLimitMinutes: number;
  feedPauseHours: number;
  feedPauseStyle: FeedPauseStyle;
  // Focus check-in: local-only browsing tracker with clock-aligned
  // notifications. A settings change applies from the next window.
  focusEnabled: boolean;
  focusIntervalMin: number; // One of FOCUS_INTERVALS, so windows align to the hour
  focusThresholdMin: number; // Distracting minutes per window that make a warning; 0 = always warn
  focusIdleTimeoutSec: number; // chrome.idle detection interval, 15..300
  focusEscalation: boolean; // 2 warnings in a row -> a notification that stays
  focusHourlySummary: boolean;
  focusQuietHours: FocusTimeRange[];
  focusTrackIncognito: boolean;
  focusRetentionDays: number;
  focusAskFirst: boolean; // Ask "What did you do?" before the real numbers
  focusDistractingDomains: string[];
  focusWorkDomains: string[];
  focusTimeRules: FocusTimeRule[];
  focusTitlesInNotifications: boolean;
  focusTitleRules: FocusTitleRule[];
  focusTitleRetentionDays: number; // 7 up to focusRetentionDays
  // Topic buckets that own the user's keywords. Source of truth -- the UI
  // edits this directly. The content blocker still reads the flat
  // `blockedKeywords` list below, which is auto-recomputed in
  // storage.saveSettings as flattenEnabledKeywords(keywordGroups). Groups
  // with `enabled: false` simply contribute nothing to that flat list.
  keywordGroups: KeywordGroup[];
  // Denormalized cache: union of keywords from enabled groups (deduped,
  // case-insensitive). Recomputed on every settings save; never edit this
  // directly from the dashboard -- write to `keywordGroups` instead.
  blockedKeywords: string[];
  keywordHits: Record<string, number>;
  // Note capture
  noteCaptureAllowlist: string[];
  // When true, every host is treated as allowlisted and `noteCaptureAllowlist`
  // is ignored. Lets the user enable pluck capture everywhere without curating
  // a per-site list. Off by default to keep the original opt-in behaviour.
  noteCaptureAllSites: boolean;
  // When true, pluck capture is active on local files opened in Chrome
  // (file:// pages: HTML/txt/md directly, PDFs via the in-extension viewer).
  // Only has any effect once the user turns on "Allow access to file URLs" for
  // the extension, which Chrome requires before injecting into file:// at all.
  noteCaptureLocalFiles: boolean;
  noteMinLength: number;
  noteRetentionDays: number;
  noteTranslateDirection: TranslateDirection;
  noteAutoTranslate: boolean;
  noteToastDurationSeconds: number;
  // Speak mode
  autoSpeakAnswer: boolean; // Default true. Auto-pronounce the correct answer on success/retry-success.
  answerSounds: boolean; // Default true. Sound effect on a right or wrong answer.
  // Hugging Face access token used by the 'kokoro-api' TTS provider to call
  // the hexgrad/Kokoro-TTS Space directly via its Gradio queue API.
  kokoroApiToken: string;
  // ElevenLabs API key used by the 'elevenlabs-api' TTS provider. Free
  // tokens at elevenlabs.io/app/settings/api-keys include the same ~10k
  // monthly credits as the browser-driven path; bypassing the page makes
  // the round-trip a single POST instead of a tab-driven automation.
  elevenLabsApiKey: string;
  // Merriam-Webster Learner's Dictionary key. Optional: when set, word audio
  // tries the official US recording first (free tier, 1,000 lookups a day).
  mwLearnersApiKey: string;
  // Word audio sources in play order. A source left out is never tried by
  // the automatic chain (the Sound dropdown can still pick it by hand).
  pronSourceOrder: string[];
  // Set once a saved order from before the Cambridge source has gained it.
  pronCambridgeMigrated: boolean;
  // Whether the Shadow player exposes the in-browser 'kokoro-local' engine.
  // Disabled by default because it carries a one-time ~92 MB model download
  // and only WebGPU/WASM-capable browsers run it smoothly. When false, the
  // engine pill is hidden from the player, the per-script readiness column
  // omits the KL badge, and a previously-saved 'kokoro-local' selection
  // falls back to Web Speech.
  enableKokoroLocal: boolean;
  // Free Gemini API key from aistudio.google.com/app/apikey. When set the
  // router prefers a direct REST call over driving gemini.google.com via the
  // content script. Empty string -> always use the browser-driven path.
  geminiApiKey: string;
  // Speak tab grader. 'local' (default) scores the recording on this device
  // with the Pronunciada model and falls back to the browser result on any
  // failure. 'browser' uses Web Speech recognition only. 'gemini' sends the
  // recorded word to Gemini for vowel-level feedback and needs an API key.
  pronCheckEngine: 'local' | 'browser' | 'gemini';
  // Set once by the storage migration that moved old 'browser' defaults to
  // 'local'. After that an explicit 'browser' choice is kept.
  pronEngineMigrated: boolean;
  // Learning path tip banner dismissed.
  ipaPathTipDismissed: boolean;
  // Finish-date planner inputs for the learning path.
  ipaPlan: IpaPlanSettings;
  // Page the popup's Dashboard button opens.
  dashboardStartPage: DashboardStartPage;
  // Free-form personal context sent as systemInstruction with every API call
  // (and prepended to the first turn on web fallback). Lets the tutor adapt
  // to the learner's mother tongue, level, goals, and preferred feedback style.
  geminiPersonalContext: string;
  // Default model selection. 'auto' walks the rotation defined by
  // geminiAutoStrategy; an explicit id pins one model and falls through to
  // web on quota exhaustion.
  geminiPreferredModel: GeminiModelChoice;
  // Two walk orders for 'auto'. 'volume' burns the 500-RPD lite pool first
  // (preserves daily capacity); 'quality' spends the flagship 20-RPD pools
  // first for sharper answers, then drops into the lite pool.
  geminiAutoStrategy: GeminiAutoStrategy;
  // Second-stage content filter. Runs only on posts that survived the
  // keyword filter; asks Gemini whether to hide each one. Disabled by
  // default and silently inert when geminiApiKey is empty.
  aiQualityFilter: AiQualityFilterSettings;
}

export interface AiQualityFilterSettings {
  enabled: boolean;
  hideAiSlop: boolean;
  hideSpam: boolean;
  hideSalesAds: boolean;
  hideLowQuality: boolean;
  // Free-form extra criteria appended to the prompt. Empty string = none.
  extraInstructions: string;
}

// Free-tier Gemini API model picker for Settings -> AI provider. Slugs match
// the IDs accepted by generativelanguage.googleapis.com/v1beta/models/<id>;
// the gemini-3 series is still in preview and carries the '-preview' suffix
// in the API even though Google's docs render the friendly name without it.
// RPM/RPD numbers were read from the user's actual Google AI Studio project
// view (ai.google.dev/gemini-api/docs/rate-limits is the spec, the project
// page applies tier overrides). HAND-CURATED -- do NOT regenerate from a
// model. Wrong slugs strand a learner on the slow web fallback because the
// REST endpoint returns 404 ("models/<id> is not found").
export type GeminiApiModelId =
  | 'gemini-3.1-flash-lite-preview'
  | 'gemini-3-flash-preview'
  | 'gemini-2.5-flash'
  | 'gemini-2.5-flash-lite';

export type GeminiModelChoice = 'auto' | GeminiApiModelId;
export type GeminiAutoStrategy = 'quality' | 'volume';

// Ordered for the Settings dropdown: 'auto' first, then explicit models sorted
// by RPD descending so the cheapest pool is the obvious explicit pick.
export const GEMINI_API_MODELS: ReadonlyArray<{ id: GeminiApiModelId; label: string; rpd: number }> = [
  { id: 'gemini-3.1-flash-lite-preview', label: 'gemini-3.1-flash-lite-preview', rpd: 500 },
  { id: 'gemini-3-flash-preview',        label: 'gemini-3-flash-preview',        rpd: 20 },
  { id: 'gemini-2.5-flash',              label: 'gemini-2.5-flash',              rpd: 20 },
  { id: 'gemini-2.5-flash-lite',         label: 'gemini-2.5-flash-lite',         rpd: 20 },
];

export const DEFAULT_SETTINGS: Settings = {
  showAfterNPosts: 10,
  pauseMinutesAfterQuiz: 0,
  activeDeckId: null,
  eliminateChars: '.,!?()\'"',
  lowercaseNormalization: true,
  domainSettings: {
    'facebook.com': { enabled: true },
    'youtube.com': { enabled: false },
    'instagram.com': { enabled: true },
  },
  fuzzyThresholds: {
    exact: 1.0,
    high: 1.0,
    medium: 1.0,
    low: 1.0,
  },
  enableKeyboardShortcuts: true,
  showKeyboardHints: true,
  allowSkip: false,
  hideFacebookReels: true,
  hideFacebookSponsored: true,
  hideFacebookSuggested: true,
  hideInstagramReels: false,
  hideInstagramSponsored: true,
  hideInstagramSuggested: true,
  hideYouTubeShorts: true,
  hideYouTubePlayables: true,
  hideFacebookStrangers: true,
  hideInstagramStrangers: true,
  hideByKeyword: true,
  blockerNetworkSignals: true,
  blockerDebugCopyButtons: false,
  blockerIgnoredUrls: ['facebook.com/messages', 'facebook.com/marketplace/messages'],
  ytEnglishOnly: false,
  ytTitlePattern: DEFAULT_YT_TITLE_PATTERN,
  ytChannelPattern: DEFAULT_YT_CHANNEL_PATTERN,
  ytVietnameseKeywords: [...DEFAULT_YT_KEYWORDS],
  ytBlockedChannels: [],
  ytAllowedChannels: [],
  ytWatchCover: true,
  ytFilterDebug: false,
  messengerFocusMode: false,
  messengerTheme: 'default',
  messengerHideChatList: false,
  feedLimitEnabled: false,
  feedLimitMinutes: 15,
  feedPauseHours: 2,
  feedPauseStyle: 'panel',
  focusEnabled: true,
  focusIntervalMin: 15,
  focusThresholdMin: 5,
  focusIdleTimeoutSec: 60,
  focusEscalation: true,
  focusHourlySummary: true,
  focusQuietHours: [],
  focusTrackIncognito: false,
  focusRetentionDays: 90,
  focusAskFirst: false,
  focusDistractingDomains: [...DEFAULT_FOCUS_DISTRACTING_DOMAINS],
  focusWorkDomains: [],
  focusTimeRules: [],
  focusTitlesInNotifications: false,
  focusTitleRules: DEFAULT_FOCUS_TITLE_RULES.map(r => ({ ...r })),
  focusTitleRetentionDays: 30,
  keywordGroups: [],
  blockedKeywords: [],
  keywordHits: {},
  noteCaptureAllowlist: ['app.zim.vn'],
  noteCaptureAllSites: false,
  noteCaptureLocalFiles: true,
  noteMinLength: 2,
  noteRetentionDays: 0,
  noteTranslateDirection: 'auto',
  noteAutoTranslate: true,
  noteToastDurationSeconds: 10,
  autoSpeakAnswer: true,
  answerSounds: true,
  kokoroApiToken: '',
  elevenLabsApiKey: '',
  mwLearnersApiKey: '',
  pronCambridgeMigrated: false,
  pronSourceOrder: ['cambridge', 'mw', 'oxford', 'google-us', 'opendict'],
  enableKokoroLocal: false,
  geminiApiKey: '',
  pronCheckEngine: 'local',
  pronEngineMigrated: false,
  ipaPathTipDismissed: false,
  ipaPlan: DEFAULT_IPA_PLAN,
  dashboardStartPage: '',
  geminiPersonalContext: '',
  geminiPreferredModel: 'auto',
  geminiAutoStrategy: 'volume',
  aiQualityFilter: {
    enabled: false,
    hideAiSlop: true,
    hideSpam: true,
    hideSalesAds: true,
    hideLowQuality: true,
    extraInstructions: '',
  },
};

export type TranslateLang = 'en' | 'vi';

// Re-exported from translate/wordFamily so consumers can import note-shape
// helpers from a single place.
export type { DictionarySense, PartOfSpeech } from './translate';
export type { DerivedForm } from './wordFamily';
import type { DashboardStartPage } from './dashboardPages';
import type { DictionarySense } from './translate';
import type { DerivedForm } from './wordFamily';

// Notes feature
export interface Note {
  id: string;
  text: string;
  url: string;
  pageTitle: string;
  domain: string;
  createdAt: number;
  translation?: string;
  translationLang?: TranslateLang;
  // Single-word enrichment. Both fields are only populated when the captured
  // selection is a single word (see isSingleWord). senses lists POS-grouped
  // translations; derivedForms is the morphological family (English source only).
  senses?: DictionarySense[];
  derivedForms?: DerivedForm[];
}

export type NewNote = Omit<Note, 'id' | 'createdAt'>;

// Notebooks feature: manually-authored Obsidian-style markdown documents.
// Metadata lives in chrome.storage.local (so onChanged live-sync stays cheap);
// the markdown body and image attachments live in IndexedDB via notebookStore.
export interface Notebook {
  id: string;
  title: string;
  // '/Demo/Subfolder' style flat path. '' (empty string) means root. Folders
  // are inferred from these strings; there is no separate folder entity.
  folderPath: string;
  tags: string[];
  // Free-form key/value rows shown in the editor's Properties block. Keys are
  // arbitrary strings (e.g. 'type', 'author', 'source'); values are plain
  // strings rendered as YAML front-matter on .md export.
  properties: Record<string, string>;
  createdAt: number;
  updatedAt: number;
}

export type NewNotebook = Omit<Notebook, 'id' | 'createdAt' | 'updatedAt'>;

// Review Statistics
export interface ReviewRecord {
  cardId: string;
  deckId: string;
  timestamp: number;
  grade: Grade;
  responseTimeMs: number;
}

export interface DailyStats {
  date: string; // YYYY-MM-DD
  reviews: number;
  correct: number;
  incorrect: number;
  averageEase: number;
  // Optional for back-compat with stored payloads written before these fields
  // existed; readers must treat undefined the same as 0.
  practiceMs?: number;          // Sum of responseTimeMs accrued today.
  shadowSec?: number;           // Total shadow-practice seconds.
  conversationCount?: number;   // Sidebar chat turns sent.
  notesAdded?: number;          // Notes captured today (post-dedupe).
  // AI pronunciation check (Shadow tab) -- only saved runs (avg score >=
  // LOW_SCORE_THRESHOLD) are counted, so this measures real attempts.
  pronCheckRuns?: number;       // Count of saved pron-check runs today.
  pronCheckAvgScore?: number;   // Running mean of (pronunciation+naturalness+fluency)/3 across today's runs.
  pronCheckBestScore?: number;  // Highest single-run average score recorded today.
}

export interface Stats {
  totalReviews: number;
  totalCards: number;
  averageAccuracy: number;
  currentStreak: number;
  longestStreak: number;
  lastReviewDate: string | null;
  dailyStats: DailyStats[];
  reviewHistory: ReviewRecord[];
}

// Message Types for Chrome Runtime Communication
export interface GetNextCardMessage {
  type: 'get_next_card_for_domain';
  domain: string;
}

export interface CardAnsweredMessage {
  type: 'card_answered';
  cardId: string;
  grade: Grade;
  responseTimeMs: number;
}

export interface BatchImportMessage {
  type: 'batch_import';
  cards: Omit<Card, 'id' | 'due' | 'intervalDays' | 'ease' | 'repetitions' | 'lapses' | 'createdAt' | 'updatedAt'>[];
  deckId: string;
}

export interface GetSettingsMessage {
  type: 'get_settings';
}

export interface SetSettingsMessage {
  type: 'set_settings';
  settings: Partial<Settings>;
}

export interface IncrementKeywordHitsMessage {
  type: 'increment_keyword_hits';
  hits: Record<string, number>;
}

export interface GetDecksMessage {
  type: 'get_decks';
}

export interface SaveDeckMessage {
  type: 'save_deck';
  deck: Omit<Deck, 'id' | 'createdAt' | 'updatedAt'> | Deck;
}

export interface DeleteDeckMessage {
  type: 'delete_deck';
  deckId: string;
}

export interface GetCardsMessage {
  type: 'get_cards';
  deckId?: string;
}

export interface SaveCardMessage {
  type: 'save_card';
  card: Omit<Card, 'id' | 'due' | 'intervalDays' | 'ease' | 'repetitions' | 'lapses' | 'createdAt' | 'updatedAt'> | Card;
}

export interface DeleteCardMessage {
  type: 'delete_card';
  cardId: string;
}

export interface GetStatsMessage {
  type: 'get_stats';
}

export interface PauseSiteMessage {
  type: 'pause_site';
  domain: string;
  minutes: number;
}

export interface DisableSiteMessage {
  type: 'disable_site';
  domain: string;
}

export interface SkipCardMessage {
  type: 'skip_card';
  cardId: string;
  snoozeMinutes: number;
}

export interface OpenDashboardMessage {
  type: 'open_dashboard';
  // Dashboard route without the '#', e.g. 'settings'.
  hash?: string;
}

export interface OpenSidePanelMessage {
  type: 'open_side_panel';
}

export interface OpenPdfViewerMessage {
  type: 'open_pdf_viewer';
  // Absolute file:// URL of the local PDF to open in the in-extension viewer.
  fileUrl: string;
}

export interface GetMessengerThemeCssMessage {
  type: 'get_messenger_theme_css';
  theme: Exclude<MessengerThemeId, 'default'>;
}

export interface GetNextStudyCardMessage {
  type: 'get_next_study_card';
  deckId?: string;
  // When true, return the next card even if nothing is due. Powers the
  // "Practice anyway" flow on the Study tab so learners can keep drilling
  // after the daily queue is empty without waiting on the SM-2 schedule.
  practiceMode?: boolean;
}

// Ordered due cards (snoozed removed, deckName set) for the feed pause quiz
// feed. Never includes not-yet-due cards: the feed ends with "All caught up".
export interface GetDueStudyCardsMessage {
  type: 'get_due_study_cards';
  deckId?: string;
  limit?: number;
}

export interface SaveNoteMessage {
  type: 'save_note';
  note: NewNote;
}

export interface GetNotesMessage {
  type: 'get_notes';
}

export interface DeleteNoteMessage {
  type: 'delete_note';
  noteId: string;
}

export interface ClearNotesMessage {
  type: 'clear_notes';
}

// Notebook metadata + body messages. Body and attachment storage stays on the
// dashboard side (IndexedDB) so the body never travels through the message
// channel; the background only owns the metadata list.
export interface GetNotebooksMessage {
  type: 'get_notebooks';
}

export interface SaveNotebookMessage {
  type: 'save_notebook';
  // Either an existing Notebook (update) or a NewNotebook (create).
  notebook: NewNotebook | Notebook;
}

export interface DeleteNotebookMessage {
  type: 'delete_notebook';
  notebookId: string;
}

// Folder rename / drag-move: every notebook whose folderPath starts with
// `fromPath` is rewritten to start with `toPath`. Use empty 'fromPath' to
// move every root-level notebook into a folder.
export interface MoveNotebookFolderMessage {
  type: 'move_notebook_folder';
  fromPath: string;
  toPath: string;
}

export interface CheckForUpdateMessage {
  type: 'check_for_update';
}

export interface GetUpdateInfoMessage {
  type: 'get_update_info';
}

export interface InstallUpdateMessage {
  type: 'install_update';
}

// AI provider automation (Gemini)
export type GeminiJobStage =
  | 'opening'
  | 'attaching'
  | 'pasting'
  | 'submitting'
  | 'streaming'
  | 'extracting'
  | 'done'
  | 'error'
  | 'fallback';

// 'cards' is the legacy note->quiz import flow that pastes a prompt and
// extracts a CSV at the end. 'explain' is the AI-support flow that streams the
// full text response back to the dashboard token-by-token.
export type GeminiJobMode = 'cards' | 'explain';

// Optional file attachment (e.g. an audio recording for pronunciation check).
// The content script decodes this into a File and uploads it before pasting
// the prompt.
export interface GeminiJobAudio {
  base64: string;       // raw base64 (no data: prefix)
  mimeType: string;     // e.g. 'audio/webm'
  filename: string;     // e.g. 'pronunciation-take.webm'
}

export interface GeminiJob {
  jobId: string;
  prompt: string;
  // Optional for back-compat with any older queued job; defaults to 'cards'.
  mode?: GeminiJobMode;
  audio?: GeminiJobAudio;
  createdAt: number;
}

export interface GeminiJobStatusMessage {
  type: 'gemini_job_status';
  jobId: string;
  stage: GeminiJobStage;
  detail?: string;
}

export interface GeminiResultMessage {
  type: 'gemini_result';
  jobId: string;
  ok: boolean;
  csv?: string;
  raw?: string;
  // Final raw text from explain-mode jobs (no CSV extraction performed).
  text?: string;
  error?: string;
}

export interface GeminiStreamChunkMessage {
  type: 'gemini_stream_chunk';
  jobId: string;
  // Full accumulated text snapshot, not a delta. Sending whole snapshots is
  // simpler and idempotent: the renderer just shows the latest.
  text: string;
  done: boolean;
}

// Shadow practice (English shadowing) types

// Job protocol for cloud TTS providers (ElevenLabs, Kokoro). Mirrors the
// Gemini job/result/status pattern but for audio output: the dashboard pushes
// a TTSJob to chrome.storage, the provider's content script picks it up,
// drives the page, and posts back a TTSJobStatus stream + a final TTSJobResult.
export type TTSJobStage =
  | 'opening'        // Window is being created
  | 'navigating'     // Tab is loading the provider page
  | 'configuring'    // Selecting model, voice, etc.
  | 'submitting'     // Pasting text and clicking Generate
  | 'queued'         // Cloud queued the job (Kokoro Space under load)
  | 'capturing'      // Audio is being recorded / fetched
  | 'done'
  | 'error';

export interface TTSJob {
  jobId: string;
  providerId: TTSProviderId;
  voice: string;        // Provider-specific voice id (e.g. 'Rachel' for 11L, 'af_heart' for Kokoro)
  text: string;
  modelHint?: string;   // e.g. 'flash-v2.5' so the script can lock the model
  createdAt: number;
}

export interface TTSJobStatusMessage {
  type: 'tts_job_status';
  jobId: string;
  stage: TTSJobStage;
  detail?: string;
  // Gradio-style queue position when stage === 'queued'.
  queuePosition?: number;
}

export interface TTSJobResultMessage {
  type: 'tts_result';
  jobId: string;
  ok: boolean;
  // Base64-encoded audio bytes, decoded on the dashboard side. Inline rather
  // than a /file URL because the dashboard origin may not have the cookie/CORS
  // grants the provider page does.
  audioBase64?: string;
  mime?: string;        // e.g. 'audio/mpeg' or 'audio/wav'
  // Optional credit count scraped from the page. Dashboard shows it in a pill.
  creditsRemaining?: number;
  error?: string;
}

// Which TTS engine the shadowing player uses to render audio.
//
// - 'web-speech': browser's built-in Web Speech API. Always-on fallback,
//   offline, no quota, voice quality varies by OS.
// - 'elevenlabs-api': calls api.elevenlabs.io directly with a user-supplied
//   API key. Same Flash v2.5 model and ~10k monthly credits as a logged-in
//   browser session, but a single fetch round-trip with no automation.
// - 'kokoro-api': calls the public hexgrad/Kokoro-TTS HuggingFace Space via
//   its Gradio queue API, authenticated with a Hugging Face access token.
//   Free tier shares the Space's daily ZeroGPU quota (~4 GPU-min/day).
// - 'kokoro-local': runs the Kokoro-82M ONNX model 100% in-browser via
//   kokoro-js (Transformers.js + WASM/WebGPU). One-time ~92 MB model
//   download from the HF CDN, then no network. Offscreen-document hosted
//   so the heavy inference doesn't block the dashboard tab and doesn't
//   need a service-worker that supports WASM/WebGPU.
export type TTSProviderId = 'web-speech' | 'elevenlabs-api' | 'kokoro-api' | 'kokoro-local';

export interface ShadowLine {
  speaker: string;            // 'A' | 'B' | 'C' | ...
  text: string;
  glossVi?: string;           // Optional Vietnamese gloss for the line (level <= B1)
  ipaFocus?: string[];        // Phoneme symbols (without slashes) the model flagged for this line
}

export type ShadowLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

export interface ShadowScript {
  id: string;
  title: string;
  level: ShadowLevel;
  speakerCount: number;
  durationSec: number;
  rate: number;               // Default playback rate at the time of generation
  targetWords: string[];
  context: string;
  lines: ShadowLine[];
  createdAt: number;
}

// A word the learner got wrong in a listening question. Kept per sound inside
// IpaProgressEntry so it rides along with the existing save, sync and backup.
export interface IpaMissedWord {
  word: string;          // the word that played
  picked: string;        // the wrong choice: a word, or "/ɪ/" for a which-sound question
  count: number;         // times missed
  lastMissedAt: number;  // Unix ms
  rightInRow: number;    // correct answers since the last miss
}

// Per-phoneme reception (listening) and production (speaking) accuracy. New
// optional fields default to undefined for entries written before they
// existed; readers must treat undefined the same as 0.
export interface IpaProgressEntry {
  correct: number;            // listening drill correct
  total: number;              // listening drill attempts
  lastSeen: number;           // Unix ms
  productionCorrect?: number; // speaking-tab passes
  productionTotal?: number;   // speaking-tab attempts
  dictationCorrect?: number;  // Type it sentences right on the first try
  dictationTotal?: number;    // Type it sentences finished
  firstSeen?: number;         // Unix ms; set on first ever record
  masteredAt?: number;        // Unix ms; set once when isMastered first flips true
  missedWords?: IpaMissedWord[]; // listening misses still to clear; absent on old saves
}

export type IpaProgress = Record<string, IpaProgressEntry>;

// Daily-practice calendar for the Foundation header's streak counter. Stored
// as deduped YYYY-MM-DD strings so the streak survives clock-skew across
// devices and the comparison is purely string-based.
export interface IpaStudyStats {
  practiceDates: string[];
  // Attempts per local day (YYYY-MM-DD) and sound symbol, kept for 60 days.
  // Older saves lack this field, so readers must treat undefined as empty.
  dailyCounts?: Record<string, Record<string, number>>;
}

// A word the learner typed in the word checker. Only words with a known US
// IPA are saved, so the drill can sort them by sound.
export interface IpaCustomWord {
  word: string;          // lower case
  ipa: string;           // US IPA without slashes
  symbol: string;        // drill sound (stressed vowel), key in PHONEMES
  addedAt: number;
}


// Local-day counter for Merriam-Webster lookups (free tier: 1,000 a day).
export interface MwUsage {
  date: string; // local YYYY-MM-DD
  count: number;
}

// Credit of a cached Open Dictionary clip, keyed by `<source>|<word>`.
export type PronAudioCredits = Record<
  string,
  { author?: string; license?: string; url?: string }
>;

// AI pronunciation check (Shadow practice). One run per recording.
export interface PronCheckScores {
  pronunciation: number;     // 0-100
  naturalness: number;       // 0-100
  fluency: number;           // 0-100
}

// problemWords carries the IPA tag(s) Gemini flagged for that miss, so
// aggregation can roll up by phoneme as well as by word. Empty phonemes[]
// is allowed (e.g. wrong word entirely, no specific phoneme blame).
//
// Each flag falls into one of two buckets:
//   - 'pronunciation' (confidence 'high'): audio-confirmed phoneme-level error.
//   - 'uncertain_asr_mismatch' (confidence 'low'): the recognizer heard a
//     substitute but the audio didn't clearly show a mispronunciation; common
//     on proper nouns, acronyms, and technical vocab where the browser's ASR
//     fails on its own. These are surfaced to the learner with a softer label
//     and excluded from the practice-plan tallies.
// All bucket fields are optional for back-compat with older stored runs;
// renderers and aggregators default to confidence 'high' / type 'pronunciation'
// when missing.
export type PronCheckConfidence = 'high' | 'low';
export type PronCheckIssueType = 'pronunciation' | 'uncertain_asr_mismatch';

export interface PronCheckProblemWord {
  word: string;
  phonemes: string[];        // IPA symbols without slashes, e.g. ['θ']
  reason?: string;           // optional one-liner
  confidence?: PronCheckConfidence;
  issueType?: PronCheckIssueType;
  asrHeard?: string;         // what the browser recognizer caught here, if applicable
}

export interface PronCheckLineNote {
  idx: number;               // line index in ShadowScript.lines
  said: string;              // what the model heard
  problemWords: PronCheckProblemWord[];
  tip: string;               // short coaching tip
}

export interface PronCheckReport {
  scores: PronCheckScores;
  summary: string;           // markdown-lite paragraph
  lines: PronCheckLineNote[];
}

export interface PronCheckRun {
  id: string;                // generateId()
  createdAt: number;         // Unix ms
  durationSec: number;       // length of the recording
  report: PronCheckReport;
}

// Messages for Shadow + IPA persistence
export interface GetShadowScriptsMessage {
  type: 'get_shadow_scripts';
}
export interface SaveShadowScriptMessage {
  type: 'save_shadow_script';
  script: ShadowScript;
}
export interface DeleteShadowScriptMessage {
  type: 'delete_shadow_script';
  scriptId: string;
}
export interface GetIpaProgressMessage {
  type: 'get_ipa_progress';
}
export interface SetIpaProgressMessage {
  type: 'set_ipa_progress';
  progress: IpaProgress;
}
export interface GetIpaStatsMessage {
  type: 'get_ipa_stats';
}
export interface SetIpaStatsMessage {
  type: 'set_ipa_stats';
  stats: IpaStudyStats;
}

// Practice / engagement counters surfaced in the Statistics tab.
export interface RecordShadowPracticeMessage {
  type: 'record_shadow_practice';
  ms: number;
}

export interface RecordConversationMessage {
  type: 'record_conversation';
}

export interface RecordPronCheckMessage {
  type: 'record_pron_check';
  // Average of the three axis scores (0-100) for the run that was just saved.
  averageScore: number;
}

// Second-stage AI content filter. Content script ships a normalized post
// text + the configHash already computed locally so cache lookups don't
// require a second round-trip. promptConfig is the resolved per-call
// payload used to build the prompt; passing it explicitly keeps the
// background handler independent of stored Settings shape.
export interface AiQualityReviewMessage {
  type: 'ai_quality_review';
  text: string;
  configHash: string;
  promptConfig: {
    hideAiSlop: boolean;
    hideSpam: boolean;
    hideSalesAds: boolean;
    hideLowQuality: boolean;
    extraInstructions: string;
  };
}

// Which category triggered an AI hide verdict. Used by the content script to
// bump per-category counters and by the popup to break down the AI-hidden
// total. 'ai_custom' covers verdicts driven by the free-text extra
// instructions or any reason value the model returned outside the four preset
// buckets.
export type AiReason = 'ai_slop' | 'ai_spam' | 'ai_sales' | 'ai_low_quality' | 'ai_custom';

export const AI_REASONS: readonly AiReason[] = [
  'ai_slop',
  'ai_spam',
  'ai_sales',
  'ai_low_quality',
  'ai_custom',
];

export interface AiQualityReviewResultData {
  hide: boolean;
  cached: boolean;
  // Present when hide is true; absent on keep verdicts. Older cache entries
  // written before per-reason tracking existed default to 'ai_custom'.
  reason?: AiReason;
}

export type AiHideCounts = Record<AiReason, number>;

// Daily history entry for the Stats panel. `counts` only carries the reasons
// that fired at least once that day; readers default missing keys to 0.
export interface AiHideDaily {
  date: string;            // YYYY-MM-DD (local)
  counts: Partial<AiHideCounts>;
}

export interface AiHideStats {
  total: AiHideCounts;     // all-time per-reason totals
  daily: AiHideDaily[];    // newest entry last, capped at 90 days
}

export function emptyAiHideCounts(): AiHideCounts {
  return { ai_slop: 0, ai_spam: 0, ai_sales: 0, ai_low_quality: 0, ai_custom: 0 };
}

export function emptyAiHideStats(): AiHideStats {
  return { total: emptyAiHideCounts(), daily: [] };
}

export interface RecordAiHideMessage {
  type: 'record_ai_hide';
  reason: AiReason;
}

export interface GetAiHideStatsMessage {
  type: 'get_ai_hide_stats';
}

// Shared across all Facebook tabs. lockedUntil is a Unix ms timestamp, or
// null when the feed is not paused.
export interface FeedBudgetState {
  usedMs: number;
  lastActiveAt: number;
  lockedUntil: number | null;
}

export const EMPTY_FEED_BUDGET: FeedBudgetState = { usedMs: 0, lastActiveAt: 0, lockedUntil: null };

export interface FeedBudgetAddUsageMessage {
  type: 'feed_budget_add_usage';
  ms: number;
}

export interface GetFeedBudgetMessage {
  type: 'get_feed_budget';
}

export type FocusReportRange = 'day' | 'week' | 'month';

export interface GetFocusTodayMessage {
  type: 'get_focus_today';
}

export interface GetFocusReportMessage {
  type: 'get_focus_report';
  range: FocusReportRange;
  anchor: string; // Local date "YYYY-MM-DD" inside the wanted period
}

// One check-in window in epoch ms, as named by a notification.
export interface GetFocusWindowMessage {
  type: 'get_focus_window';
  start: number;
  end: number;
}

export interface FocusMarkDomainMessage {
  type: 'focus_mark_domain';
  domain: string;
  category: FocusCategory;
}

export interface FocusSnoozeMessage {
  type: 'focus_snooze';
  minutes: number; // 0 cancels the snooze
}

export interface FocusExportMessage {
  type: 'focus_export';
  format: 'csv' | 'json';
}

export interface FocusDeleteAllMessage {
  type: 'focus_delete_all';
}

export interface FocusTestNotificationMessage {
  type: 'focus_test_notification';
}

export interface GetFocusStatusMessage {
  type: 'get_focus_status';
}

// Rewrites the titles already stored with one new rule (PT-12).
export interface FocusApplyTitleRuleMessage {
  type: 'focus_apply_title_rule';
  rule: FocusTitleRule;
}

export interface SaveCambridgeClipMessage {
  type: 'save_cambridge_clip';
  word: string;
  base64: string;
  mime: string;
}

// Moves one channel to a list, or out of both with 'none'. Responds with the
// updated Settings. The popup, the watch cover and the block button use this
// instead of set_settings, so they never write back a stale list.
export interface YtSetChannelRuleMessage {
  type: 'yt_set_channel_rule';
  channel: YtChannelRule;
  list: YtChannelList;
}

export type Message =
  | SaveCambridgeClipMessage
  | YtSetChannelRuleMessage
  | GetNextCardMessage
  | CardAnsweredMessage
  | BatchImportMessage
  | GetSettingsMessage
  | SetSettingsMessage
  | IncrementKeywordHitsMessage
  | GetDecksMessage
  | SaveDeckMessage
  | DeleteDeckMessage
  | GetCardsMessage
  | SaveCardMessage
  | DeleteCardMessage
  | GetStatsMessage
  | PauseSiteMessage
  | DisableSiteMessage
  | SkipCardMessage
  | OpenDashboardMessage
  | OpenSidePanelMessage
  | OpenPdfViewerMessage
  | GetMessengerThemeCssMessage
  | GetNextStudyCardMessage
  | GetDueStudyCardsMessage
  | SaveNoteMessage
  | GetNotesMessage
  | DeleteNoteMessage
  | ClearNotesMessage
  | GetNotebooksMessage
  | SaveNotebookMessage
  | DeleteNotebookMessage
  | MoveNotebookFolderMessage
  | CheckForUpdateMessage
  | GetUpdateInfoMessage
  | InstallUpdateMessage
  | GeminiJobStatusMessage
  | GeminiResultMessage
  | GeminiStreamChunkMessage
  | TTSJobStatusMessage
  | TTSJobResultMessage
  | GetShadowScriptsMessage
  | SaveShadowScriptMessage
  | DeleteShadowScriptMessage
  | GetIpaProgressMessage
  | SetIpaProgressMessage
  | GetIpaStatsMessage
  | SetIpaStatsMessage
  | RecordShadowPracticeMessage
  | RecordConversationMessage
  | RecordPronCheckMessage
  | AiQualityReviewMessage
  | RecordAiHideMessage
  | GetAiHideStatsMessage
  | FeedBudgetAddUsageMessage
  | GetFeedBudgetMessage
  | GetFocusTodayMessage
  | GetFocusReportMessage
  | FocusMarkDomainMessage
  | FocusSnoozeMessage
  | FocusExportMessage
  | FocusDeleteAllMessage
  | FocusTestNotificationMessage
  | GetFocusStatusMessage
  | FocusApplyTitleRuleMessage
  | GetFocusWindowMessage;

// Response Types
export interface SuccessResponse<T = undefined> {
  ok: true;
  data?: T;
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type Response<T = undefined> = SuccessResponse<T> | ErrorResponse;

// Import Types
export interface ParsedCard {
  front: string;
  back: string;
  backExtra?: string;
  kind: CardKind;
  options?: string[];
  correct?: number | number[];
  canonicalAnswers?: string[];
  mediaUrl?: string;
  tags?: string[];
  deckName?: string;
}

export interface ParseResult {
  cards: ParsedCard[];
  errors: ParseError[];
}

export interface ParseError {
  line: number;
  message: string;
  raw: string;
}

// Utility Types
export type NewCard = Omit<Card, 'id' | 'due' | 'intervalDays' | 'ease' | 'repetitions' | 'lapses' | 'createdAt' | 'updatedAt'>;
export type NewDeck = Omit<Deck, 'id' | 'createdAt' | 'updatedAt'>;

// Storage Keys
export const STORAGE_KEYS = {
  DECKS: 'scrolllearn_decks',
  CARDS: 'scrolllearn_cards',
  SETTINGS: 'scrolllearn_settings',
  STATS: 'scrolllearn_stats',
  REVIEW_HISTORY: 'scrolllearn_review_history',
  PAUSED_SITES: 'scrolllearn_paused_sites',
  DUE_QUEUE: 'scrolllearn_due_queue',
  NOTES: 'scrolllearn_notes',
  NOTEBOOKS: 'scrolllearn_notebooks',
  // One-shot flag set by the dashboard after the bundled sample
  // notebooks are seeded on first install. Once true we never seed again
  // even if the user empties the Notebooks tab.
  NOTEBOOKS_SEEDED: 'scrolllearn_notebooks_seeded',
  UPDATE_INFO: 'scrolllearn_update_info',
  SHADOW_SCRIPTS: 'scrolllearn_shadow_scripts',
  SHADOW_PRON_HISTORY: 'scrolllearn_shadow_pron_history',
  IPA_PROGRESS: 'scrolllearn_ipa_progress',
  IPA_STATS: 'scrolllearn_ipa_stats',
  IPA_CUSTOM_WORDS: 'scrolllearn_ipa_custom_words',
  PRON_AUDIO_CREDITS: 'scrolllearn_pron_audio_credits',
  // Hugging Face revision of the on-device scorer model the learner updated to.
  PRON_SCORER_REVISION: 'scrolllearn_pron_scorer_revision',
  MW_USAGE: 'scrolllearn_mw_usage',
  NOTEBOOK_VIEW_MODE: 'scrolllearn_notebook_view_mode',
  PDF_ANNOTATION_FONT_SIZE: 'scrolllearn_pdf_annotation_font_size',
  // Per-model free-tier counters for the Gemini API path. Contents:
  // Record<GeminiApiModelId, { dayBucket, dayCount, minuteBucket, minuteCount, cooldownUntil? }>
  GEMINI_API_USAGE: 'scrolllearn_gemini_api_usage',
  // LRU cache of AI content-filter verdicts. Stored as { key, hide }[]
  // where key = `${configHash}|${textHash}`. Capped at 500 entries.
  AI_QUALITY_CACHE: 'scrolllearn_ai_quality_cache',
  // Persistent counters for posts hidden by the AI quality filter, broken
  // down by reason. Powers the "AI content review" panel on the Stats tab.
  AI_HIDE_STATS: 'scrolllearn_ai_hide_stats',
  // FeedBudgetState for the Facebook home feed time limit.
  FEED_BUDGET: 'scrolllearn_feed_budget',
  // Focus check-in. Usage lives in one key per local day
  // (FOCUS_DAY_PREFIX + "YYYY-MM-DD"); FOCUS_DAYS lists the stored dates so
  // prune and delete never have to read all of chrome.storage.
  FOCUS_DAY_PREFIX: 'scrolllearn_focus_day_',
  FOCUS_DAYS: 'scrolllearn_focus_days',
  FOCUS_TRACKER: 'scrolllearn_focus_tracker',
  FOCUS_CHECKIN: 'scrolllearn_focus_checkin',
  // Page title time, one key per local day, with its own shorter retention.
  FOCUS_TITLE_PREFIX: 'scrolllearn_focus_titles_',
  FOCUS_TITLE_DAYS: 'scrolllearn_focus_title_days',
} as const;

// Update Info
export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  downloadUrl: string | null;
  releaseUrl: string | null;
  releaseNotes: string | null;
  checkedAt: number;
  error?: string;
}

// Generate unique ID
export function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 9)}`;
}

// Create new card with defaults
export function createCard(data: NewCard): Card {
  const now = Date.now();
  return {
    ...data,
    id: generateId(),
    due: now, // Due immediately
    intervalDays: 0,
    ease: 2.5,
    repetitions: 0,
    lapses: 0,
    createdAt: now,
    updatedAt: now,
  };
}

// Create new deck with defaults
export function createDeck(data: NewDeck): Deck {
  const now = Date.now();
  return {
    ...data,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };
}

// Create new note with defaults
export function createNote(data: NewNote): Note {
  return {
    ...data,
    id: generateId(),
    createdAt: Date.now(),
  };
}

// Create new notebook metadata with defaults. Body lives separately in
// IndexedDB and is empty until the user starts typing.
export function createNotebook(data: NewNotebook): Notebook {
  const now = Date.now();
  return {
    ...data,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };
}
