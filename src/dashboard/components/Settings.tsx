import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  Settings as SettingsType,
  Response,
  TranslateDirection,
  GeminiApiModelId,
  GeminiModelChoice,
  GeminiAutoStrategy,
  KeywordGroup,
  MessengerThemeId,
  FeedPauseStyle,
  FocusCategory,
  FocusTitleRule,
  FocusTitleRuleKind,
} from '../../common/types';
import {
  DEFAULT_FOCUS_DISTRACTING_DOMAINS,
  DEFAULT_FOCUS_TITLE_RULES,
  DEFAULT_SETTINGS,
  FOCUS_INTERVALS,
  GEMINI_API_MODELS,
  STORAGE_KEYS,
} from '../../common/types';
import { setDomainCategory as setFocusDomainCategory } from '../../common/focus/classify';
import { normalizeDomainInput } from '../../common/focus/domain';
import type { FocusStatus } from '../../background/focus/notifier';
import {
  clampTitleRetention,
  newTitleRuleId,
  parseTitleRulesFile,
  previewTitle,
  titleRulesToJson,
  validateTitleRule,
} from '../../common/focus/titles';
import { newKeywordGroupId } from '../../common/storage';
import { SOURCE_LABELS } from '../../common/pronAudio/sources';
import { formatApiKeys, hashApiKey, parseApiKeys } from '../../common/gemini/keys';
import { MODEL_QUOTAS, getUsageByKey, type GeminiUsageByKey } from '../../common/gemini/quota';
import {
  checkAndUpdateLocalScorer,
  downloadLocalScorer,
  getLocalScorerStatus,
  isLocalScorerSupported,
  removeLocalScorer,
  type LocalScorerStatus,
} from '../../common/pronScorer/client';
import { RELEASES_URL, releaseUrl } from '../../common/pronScorer/updates';
import { parseRegexEntry, validateAllowlistEntry } from '../../common/allowlist';
import { normalizeIgnoreEntry, validateIgnoreEntry } from '../../common/urlIgnore';
import EditorialHeader from './EditorialHeader';
import Select from './Select';
import SettingsKeywordSuggest from './SettingsKeywordSuggest';
import SettingsKeywordAutoGroup from './SettingsKeywordAutoGroup';
import { useConfirm } from '../hooks/useConfirm';
import { exportBackupFile } from '../utils/backupExport';

interface SettingsProps {
  settings: SettingsType;
  onSave: (settings: Partial<SettingsType>) => Promise<Response<SettingsType>>;
  decks: unknown;
}

function normalizeAllowlistInput(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (parseRegexEntry(value)) return value;
  let host = value.toLowerCase();
  host = host.replace(/^[a-z]+:\/\//, '');
  host = host.split('/')[0];
  host = host.replace(/^(www\.|m\.)/, '');
  return host;
}

const KEYWORD_PRESETS: { label: string; keywords: string[] }[] = [
  { label: 'War & conflict',  keywords: ['war', 'conflict', 'attack', 'missile', 'bomb', 'military', 'troops'] },
  { label: 'Politics',        keywords: ['election', 'congress', 'senate', 'president', 'democrat', 'republican'] },
  { label: 'Crypto',          keywords: ['bitcoin', 'crypto', 'ethereum', 'nft', 'blockchain', 'defi', 'altcoin'] },
  { label: 'Celebrity',       keywords: ['celebrity', 'gossip', 'drama', 'kardashian', 'paparazzi'] },
  { label: 'Sports scores',   keywords: ['score', 'match result', 'standings', 'league table', 'fixture'] },
];

const SUPPORTED_DOMAINS = [
  { domain: 'facebook.com',  label: 'facebook.com',  reels: 'hideFacebookReels',  sponsored: 'hideFacebookSponsored',  suggested: 'hideFacebookSuggested',  strangers: 'hideFacebookStrangers',  hides: 'Reels · Sponsored · Suggested · Strangers' },
  { domain: 'instagram.com', label: 'instagram.com', reels: 'hideInstagramReels', sponsored: 'hideInstagramSponsored', suggested: 'hideInstagramSuggested', strangers: 'hideInstagramStrangers', hides: 'Reels · Sponsored · Suggested · Strangers' },
  { domain: 'youtube.com',   label: 'youtube.com',   reels: 'hideYouTubeShorts',  sponsored: null,                     suggested: null,                     strangers: null,                     hides: 'Shorts only' },
] as const;

/* ----- Atoms ----- */

// Which blocks the learner folded. Kept in localStorage because it is a
// per-device view preference, not data worth syncing or backing up.
const COLLAPSED_KEY = 'scrolllearn_settings_collapsed';

function readCollapsed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function useBlockOpen(id: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => !readCollapsed().includes(id));
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      const rest = readCollapsed().filter(v => v !== id);
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next ? rest : [...rest, id]));
    } catch {
      // The fold still works for this visit when storage is blocked.
    }
  };
  return [open, toggle];
}

function Chevron({ open }: { open: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        width: 7,
        height: 7,
        borderRight: '1.5px solid var(--ink-3)',
        borderBottom: '1.5px solid var(--ink-3)',
        transform: open ? 'rotate(45deg) translateY(-2px)' : 'rotate(-45deg)',
        transition: 'transform 0.15s',
        marginRight: 2,
      }}
    />
  );
}

function SectionHead({
  num, label, count, open, onToggle, controls,
}: { num: string; label: string; count?: string; open: boolean; onToggle: () => void; controls: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={controls}
      style={{
        display: 'flex',
        width: '100%',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        marginBottom: 14,
        padding: 0,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        font: 'inherit',
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
        <Chevron open={open} />
        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{num}</span>
        <span className="eyebrow">{label}</span>
      </span>
      {count && <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{count}</span>}
    </button>
  );
}

// A settings block. The body stays mounted while folded (hidden), so inputs
// and the on-device model status keep their state.
function Section({
  num, label, count, style, children,
}: { num: string; label: string; count?: string; style?: React.CSSProperties; children: ReactNode }) {
  const [open, toggle] = useBlockOpen(`section-${num}`);
  const bodyId = `settings-block-${num}`;
  return (
    <section style={style}>
      <SectionHead num={num} label={label} count={count} open={open} onToggle={toggle} controls={bodyId} />
      <div id={bodyId} hidden={!open}>{children}</div>
    </section>
  );
}

// `stacked` puts the controls under the text, for forms wider than the
// 280px control column (they would otherwise overflow onto the hint).
function Row({ label, hint, last, stacked, children }: { label: string; hint: ReactNode; last?: boolean; stacked?: boolean; children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: stacked ? '1fr' : '1fr 280px',
        gap: stacked ? 14 : 32,
        padding: '20px 0',
        borderBottom: last ? 'none' : '1px solid var(--rule)',
        alignItems: 'center',
      }}
    >
      <div>
        <div className="serif" style={{ fontSize: 16, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 3, lineHeight: 1.45 }}>{hint}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: stacked ? 'flex-start' : 'flex-end', minWidth: 0 }}>{children}</div>
    </div>
  );
}

// A folding topic inside a long card. It splits section D without renumbering
// the section letters that the Guide and the docs refer to.
function Group({ id, label, first, children }: { id: string; label: string; first?: boolean; children: ReactNode }) {
  const [open, toggle] = useBlockOpen(`group-${id}`);
  const bodyId = `settings-group-${id}`;
  return (
    <div>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={bodyId}
        className="eyebrow"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: first ? '20px 0 0' : '28px 0 0',
          border: 'none',
          background: 'transparent',
          color: 'var(--ink-3)',
          textAlign: 'left',
          cursor: 'pointer',
        }}
      >
        <Chevron open={open} />
        {label}
      </button>
      <div id={bodyId} hidden={!open}>{children}</div>
    </div>
  );
}

const ENGINE_HINTS: Record<'local' | 'browser' | 'gemini', string> = {
  local:
    'Scores your voice on this computer, so no audio leaves it. Needs a one-time download of about 65 MB. Any problem falls back to the browser check.',
  browser:
    'Uses Chrome speech recognition. It hears the word, not the vowel, so a close sound can still pass.',
  gemini:
    'Sends each recorded word to Google for vowel-level feedback. Needs a Gemini API key in section A.',
};

function LocalScorerControls() {
  const supported = isLocalScorerSupported();
  const [status, setStatus] = useState<LocalScorerStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [percent, setPercent] = useState<number | null>(null);
  const [note, setNote] = useState<{ text: string; error?: boolean; href?: string } | null>(null);

  const refresh = async () => {
    try {
      setStatus(await getLocalScorerStatus());
    } catch {
      setStatus(null);
    }
  };

  useEffect(() => {
    if (supported) void refresh();
  }, [supported]);

  // One wrapper for all three actions, so busy, progress and errors behave the same.
  const run = async (
    task: (onProgress: (p: { loaded: number; total: number }) => void) => Promise<string | { text: string; href: string } | null>,
    failure: string,
  ) => {
    setBusy(true);
    setNote(null);
    setPercent(0);
    try {
      const text = await task(({ loaded, total }) => {
        if (total > 0) setPercent(Math.min(100, Math.round((loaded / total) * 100)));
      });
      if (typeof text === 'string') setNote({ text });
      else if (text) setNote(text);
    } catch (err) {
      setNote({ text: err instanceof Error && err.message ? err.message : failure, error: true });
    } finally {
      setBusy(false);
      setPercent(null);
      await refresh();
    }
  };

  const download = () =>
    run(async onProgress => {
      await downloadLocalScorer(onProgress);
      return null;
    }, 'The download failed. Try again.');

  const checkUpdate = () =>
    run(async onProgress => {
      const out = await checkAndUpdateLocalScorer(onProgress);
      if (out.state === 'updated') return `Updated to model ${out.revision.slice(0, 7)}. It passed a test run.`;
      if (out.state === 'up-to-date') {
        if (!out.engineNewer) return { text: 'You have the latest model.', href: RELEASES_URL };
        return {
          text: `You have the latest model. A newer engine (${out.engineNewer}) is on npm. Update the extension to use it.`,
          href: releaseUrl(out.engineNewer),
        };
      }
      return {
        text: `A newer scorer engine (${out.engineLatest}) is out. Update the extension to use it.`,
        href: releaseUrl(out.engineLatest),
      };
    }, 'The update failed. The current model is unchanged.');

  const remove = () =>
    run(async () => {
      await removeLocalScorer();
      return null;
    }, 'Could not remove the model.');

  if (!supported) {
    return (
      <div style={{ fontSize: 13, color: 'var(--warn-deep, #b76d00)' }}>
        This browser cannot run the on-device check. The browser speech check is used instead.
      </div>
    );
  }

  const downloaded = status?.downloaded === true;
  const progress = busy && percent !== null ? ` ${percent}%` : '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
      <div className="mono" style={{ fontSize: 12, color: 'var(--ink-2)' }}>
        {status === null
          ? 'Checking...'
          : downloaded
            ? `Ready  /  model ${status.revision.slice(0, 7)}${status.bundledRevision ? '' : ' (updated)'}  /  engine ${status.engineVersion}  /  about ${Math.round(status.sizeMb)} MB`
            : 'Not downloaded'}
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {downloaded ? (
          <>
            <button type="button" className="btn btn-ghost" style={{ fontSize: 13 }} disabled={busy} onClick={() => { void checkUpdate(); }}>
              {busy ? `Updating${progress}` : 'Check for update'}
            </button>
            <button type="button" className="btn btn-ghost" style={{ fontSize: 13 }} disabled={busy} onClick={() => { void remove(); }}>
              Remove
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost" style={{ fontSize: 13 }} disabled={busy || status === null} onClick={() => { void download(); }}>
            {busy ? `Downloading${progress}` : 'Download'}
          </button>
        )}
      </div>
      {note && (
        <div style={{ fontSize: 13, color: note.error ? 'var(--err, #c62828)' : 'var(--ink-2)' }}>
          {note.text}
          {note.href && (
            <>
              {' '}
              <a href={note.href} target="_blank" rel="noopener noreferrer">
                {note.href === RELEASES_URL ? 'Release notes' : 'See the release'}
              </a>
            </>
          )}
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.45 }}>
        Model by Pronunciada (ZIPA, CC BY 4.0). Code under Apache-2.0.{' '}
        <a href="https://github.com/moglearn/pronunciada" target="_blank" rel="noopener noreferrer">
          Source
        </a>
      </div>
    </div>
  );
}

function Stepper({ value, unit, min, max, step = 1, onChange }: { value: number; unit?: string; min: number; max: number; step?: number; onChange: (n: number) => void }) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));
  const btn: React.CSSProperties = {
    width: 36,
    border: 'none',
    background: 'transparent',
    cursor: 'pointer',
    color: 'var(--ink-3)',
    fontSize: 16,
    padding: 0,
  };
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'stretch',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        overflow: 'hidden',
      }}
    >
      <button type="button" onClick={() => onChange(clamp(value - step))} style={{ ...btn, borderRight: '1px solid var(--rule-2)' }} aria-label={`Decrease ${value}`}>−</button>
      <div style={{ minWidth: 80, padding: '8px 14px', display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: 4 }}>
        <span className="serif" style={{ fontSize: 18, fontWeight: 600 }}>{value}</span>
        {unit && <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{unit}</span>}
      </div>
      <button type="button" onClick={() => onChange(clamp(value + step))} style={{ ...btn, borderLeft: '1px solid var(--rule-2)' }} aria-label={`Increase ${value}`}>+</button>
    </div>
  );
}

function ToggleControl({ on, onClick, label, ariaLabel }: { on: boolean; onClick: () => void; label?: { on: string; off: string }; ariaLabel?: string }) {
  const text = label ? (on ? label.on : label.off) : (on ? 'enabled' : 'disabled');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={ariaLabel}
      className="settings-toggle"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 14px 8px 16px',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        minWidth: 180,
        justifyContent: 'space-between',
        cursor: 'pointer',
        font: 'inherit',
        color: 'inherit',
      }}
    >
      <span className="mono" style={{ fontSize: 11, color: on ? 'var(--clay-deep)' : 'var(--ink-3)', letterSpacing: '.1em', textTransform: 'uppercase' }}>{text}</span>
      <span className={'switch-editorial' + (on ? ' on' : '')} aria-hidden style={{ pointerEvents: 'none' }} />
    </button>
  );
}

function FieldInput({ value, onChange, mono, placeholder, secret, alignLeft }: { value: string; onChange: (v: string) => void; mono?: boolean; placeholder?: string; secret?: boolean; alignLeft?: boolean }) {
  // Secrets render masked by default with a small reveal toggle. Browsers
  // also avoid autofill / spellcheck / password-manager prompts on
  // type="password", which is what we want for an HF token field.
  const [revealed, setRevealed] = useState(false);
  const isSecret = !!secret;
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        minWidth: 220,
        height: 40,
        overflow: 'hidden',
      }}
    >
      <input
        type={isSecret && !revealed ? 'password' : 'text'}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        className={mono ? 'mono' : 'serif'}
        autoComplete={isSecret ? 'off' : undefined}
        spellCheck={isSecret ? false : undefined}
        style={{
          width: '100%',
          textAlign: alignLeft ? 'left' : 'right',
          padding: '0 14px',
          background: 'transparent',
          border: 'none',
          outline: 'none',
          fontSize: mono ? 13 : 15,
          fontWeight: 600,
          letterSpacing: mono ? '.05em' : 'normal',
          color: 'var(--ink)',
          height: '100%',
        }}
      />
      {isSecret && (
        <button
          type="button"
          onClick={() => setRevealed(r => !r)}
          aria-label={revealed ? 'Hide token' : 'Show token'}
          title={revealed ? 'Hide token' : 'Show token'}
          className="mono"
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--ink-3)',
            fontSize: 11,
            padding: '0 12px',
            height: '100%',
            borderLeft: '1px solid var(--rule-2)',
            letterSpacing: '.06em',
          }}
        >
          {revealed ? 'HIDE' : 'SHOW'}
        </button>
      )}
    </div>
  );
}

// A list of secrets, one masked box each, with an Add button. The value is
// the stored form: one secret per line (see common/gemini/keys.ts).
function FieldSecretList({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const toRows = (v: string) => {
    const list = parseApiKeys(v);
    return list.length > 0 ? list : [''];
  };
  const [rows, setRows] = useState(() => toRows(value));
  const [seenValue, setSeenValue] = useState(value);

  // Our own changes come back as `value`, equal to the rows, so only a real
  // outside change (another tab, a backup import) replaces the rows. That
  // keeps an empty row that was just added.
  if (seenValue !== value) {
    setSeenValue(value);
    if (value !== formatApiKeys(rows.join('\n'))) setRows(toRows(value));
  }

  const commit = (next: string[]) => {
    const formatted = formatApiKeys(next.join('\n'));
    if (formatted !== value) onChange(formatted);
  };
  const edit = (index: number, text: string) => {
    const next = rows.map((r, i) => (i === index ? text : r));
    setRows(next);
    commit(next);
  };
  // A pasted list ("a, b" or several lines) becomes one box per key.
  const settle = () => setRows(toRows(rows.join('\n')));
  const remove = (index: number) => {
    const left = rows.filter((_, i) => i !== index);
    const next = left.length > 0 ? left : [''];
    setRows(next);
    commit(next);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
      {rows.map((row, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6 }} onBlur={settle}>
          <FieldInput value={row} onChange={v => edit(i, v)} mono secret placeholder={placeholder} />
          <button
            type="button"
            onClick={() => remove(i)}
            aria-label={`Remove key ${i + 1}`}
            title="Remove key"
            className="btn btn-ghost"
            style={{ padding: '4px 10px', fontSize: 16, lineHeight: 1 }}
          >
            &times;
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() => setRows(r => [...r, ''])}
        disabled={rows[rows.length - 1] === ''}
        className="btn btn-ghost"
        style={{ padding: '6px 12px', fontSize: 12 }}
      >
        Add key
      </button>
    </div>
  );
}

function Slider({ value, label, min, max, step, onChange, format }: { value: number; label: string; min: number; max: number; step: number; onChange: (n: number) => void; format?: (n: number) => string }) {
  const display = format ? format(value) : value.toFixed(2);
  return (
    <div
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        gap: 6,
        width: 240,
        padding: '8px 14px 10px',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-4)', letterSpacing: '.1em', textTransform: 'uppercase' }}>{label}</span>
        <span className="serif" style={{ fontSize: 15, fontWeight: 600 }}>{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(parseFloat(e.target.value))}
        style={{ accentColor: 'var(--clay)', margin: 0, width: '100%' }}
      />
    </div>
  );
}

// Multi-line text input for free-form prose like the AI personal-context
// blob. Wider than FieldInput because the value is paragraphs, not a key.
function FieldTextarea({
  value,
  onChange,
  placeholder,
  rows = 6,
}: { value: string; onChange: (v: string) => void; placeholder?: string; rows?: number }) {
  return (
    <textarea
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      spellCheck={true}
      className="serif"
      style={{
        width: '100%',
        minWidth: 280,
        padding: '10px 12px',
        background: 'var(--card)',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        outline: 'none',
        fontSize: 13,
        lineHeight: 1.5,
        color: 'var(--ink)',
        resize: 'vertical',
        fontFamily: "'JetBrains Mono', ui-monospace, Menlo, monospace",
      }}
    />
  );
}

// Tiny read-only tile that shows per-model "X / RPD requests" for the Gemini
// API path. Subscribes to storage.onChanged so the counters tick up in real
// time as the dashboard's other tabs make API calls.
// Calls and quota are summed over the configured keys: each key is its own
// Google project with its own daily pool.
function GeminiUsageDisplay({ keyIds }: { keyIds: string[] }) {
  const [usage, setUsage] = useState<GeminiUsageByKey>({});

  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      void getUsageByKey().then(u => { if (!cancelled) setUsage(u); });
    };
    refresh();
    function onChanged(changes: { [key: string]: chrome.storage.StorageChange }, area: string) {
      if (area !== 'local') return;
      if (!(STORAGE_KEYS.GEMINI_API_USAGE in changes)) return;
      refresh();
    }
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      cancelled = true;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        minWidth: 260,
        padding: '8px 12px',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        fontSize: 12,
      }}
    >
      {(Object.keys(MODEL_QUOTAS) as GeminiApiModelId[]).map(id => {
        const used = keyIds.reduce((sum, k) => sum + (usage[k]?.[id]?.dayCount ?? 0), 0);
        const quota = MODEL_QUOTAS[id];
        const limit = quota.rpd * Math.max(1, keyIds.length);
        const exhausted = used >= limit;
        return (
          <div
            key={id}
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}
          >
            <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)' }}>{id}</span>
            <span
              className="mono"
              style={{
                fontSize: 11,
                color: exhausted ? 'var(--rose)' : 'var(--ink)',
                fontWeight: 600,
              }}
            >
              {used} / {limit}
            </span>
          </div>
        );
      })}
      <div className="mono" style={{ fontSize: 10, color: 'var(--ink-4)', marginTop: 2 }}>
        resets at 00:00 UTC
      </div>
    </div>
  );
}

function SourceOrderList({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const all = Object.keys(SOURCE_LABELS).filter(id => id !== 'tts');
  const enabled = value.filter(id => all.includes(id));
  const rows = [...enabled, ...all.filter(id => !enabled.includes(id))];

  function toggle(id: string) {
    onChange(enabled.includes(id) ? enabled.filter(x => x !== id) : [...enabled, id]);
  }
  function move(id: string, dir: -1 | 1) {
    const i = enabled.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= enabled.length) return;
    const next = [...enabled];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  }

  const arrow = { width: 26, height: 26, padding: 0, fontSize: 12 } as const;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 420 }}>
      {rows.map(id => {
        const on = enabled.includes(id);
        const i = enabled.indexOf(id);
        return (
          <div
            key={id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '6px 10px',
              background: 'var(--card)',
              border: '1px solid var(--rule-2)',
              borderRadius: 8,
              opacity: on ? 1 : 0.55,
            }}
          >
            <input type="checkbox" checked={on} onChange={() => toggle(id)} aria-label={`Use ${SOURCE_LABELS[id as keyof typeof SOURCE_LABELS]}`} />
            <span className="mono" style={{ width: 18, fontSize: 11, color: 'var(--ink-4)' }}>{on ? i + 1 : ''}</span>
            <span style={{ flex: 1, fontSize: 13 }}>{SOURCE_LABELS[id as keyof typeof SOURCE_LABELS]}</span>
            <button type="button" className="btn btn-ghost" style={arrow} disabled={!on || i === 0} onClick={() => move(id, -1)} aria-label="Move up" title="Move up">{'\u2191'}</button>
            <button type="button" className="btn btn-ghost" style={arrow} disabled={!on || i === enabled.length - 1} onClick={() => move(id, 1)} aria-label="Move down" title="Move down">{'\u2193'}</button>
          </div>
        );
      })}
    </div>
  );
}

function StyledSelect<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return <Select<T> size="md" width={220} value={value} options={options} onChange={onChange} />;
}

function SiteToggle({ on, onClick, dim, ariaLabel }: { on: boolean; onClick: () => void; dim?: boolean; ariaLabel?: string }) {
  if (dim) {
    return <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)', letterSpacing: '.1em' }}>—</span>;
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={ariaLabel}
      className={'switch-editorial' + (on ? ' on' : '')}
    />
  );
}

/* ----- Keyword group card ----- */

interface KeywordGroupCardProps {
  group: KeywordGroup;
  keywordHits: Record<string, number>;
  onRename: (label: string) => void;
  onToggle: () => void;
  onDelete: () => void;
  onAddKeyword: (raw: string) => void;
  onRemoveKeyword: (kw: string) => void;
}

function KeywordGroupCard({
  group,
  keywordHits,
  onRename,
  onToggle,
  onDelete,
  onAddKeyword,
  onRemoveKeyword,
}: KeywordGroupCardProps) {
  // Local-only state for the rename input so unmounted edits don't trigger
  // a save mid-typing -- we only commit on blur / Enter.
  const [labelDraft, setLabelDraft] = useState(group.label);
  const [addInput, setAddInput] = useState('');

  // Keep labelDraft in sync if the parent rewrites the group (e.g. another
  // tab/window edits settings via chrome.storage.onChanged). Uses the
  // "adjusting state on parent change" pattern from React docs -- compare
  // during render via a `prevLabel` slot so setState never runs from inside
  // a useEffect body.
  const [prevLabel, setPrevLabel] = useState(group.label);
  if (prevLabel !== group.label) {
    setPrevLabel(group.label);
    setLabelDraft(group.label);
  }

  function commitRename() {
    const cleaned = labelDraft.trim();
    if (!cleaned) {
      setLabelDraft(group.label);
      return;
    }
    if (cleaned !== group.label) onRename(cleaned);
  }

  function submitAdd() {
    const cleaned = addInput.trim();
    if (!cleaned) return;
    onAddKeyword(cleaned);
    setAddInput('');
  }

  const totalHits = group.keywords.reduce((sum, kw) => sum + (keywordHits[kw] ?? 0), 0);
  const muted = !group.enabled;

  return (
    <div
      style={{
        border: '1px solid var(--rule-2, #e0e0e0)',
        borderRadius: 8,
        padding: '12px 14px',
        background: muted ? 'var(--bg-secondary, #f8f8f8)' : 'var(--card, #fff)',
        opacity: muted ? 0.72 : 1,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <input
          type="text"
          value={labelDraft}
          onChange={e => setLabelDraft(e.target.value)}
          onBlur={commitRename}
          onKeyDown={e => {
            if (e.key === 'Enter') { e.currentTarget.blur(); }
            else if (e.key === 'Escape') { setLabelDraft(group.label); e.currentTarget.blur(); }
          }}
          aria-label={`Rename group ${group.label}`}
          className="serif"
          style={{
            flex: 1,
            padding: '4px 6px',
            fontSize: 15,
            fontWeight: 600,
            border: '1px solid transparent',
            background: 'transparent',
            color: 'var(--ink, #111)',
            outline: 'none',
            borderRadius: 4,
            textDecoration: muted ? 'line-through' : 'none',
          }}
        />
        <span
          className="mono"
          style={{ fontSize: 11, color: 'var(--ink-3, #777)', letterSpacing: '0.05em' }}
          title={`${group.keywords.length} keyword${group.keywords.length === 1 ? '' : 's'} · ${totalHits} hidden all time`}
        >
          {group.keywords.length} kw · {totalHits} blocked
        </span>
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={group.enabled}
          aria-label={`${group.enabled ? 'Mute' : 'Enable'} group ${group.label}`}
          className={'switch-editorial' + (group.enabled ? ' on' : '')}
        />
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete group ${group.label}`}
          title="Delete group"
          style={{
            background: 'transparent',
            border: '1px solid var(--rule-2, #ddd)',
            borderRadius: 6,
            padding: '4px 8px',
            cursor: 'pointer',
            color: 'var(--ink-3, #777)',
            fontSize: 12,
          }}
        >
          Delete
        </button>
      </div>

      {group.keywords.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--text-muted, #888)', padding: '4px 0 8px' }}>
          No keywords in this group yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {group.keywords.map(kw => {
            const hits = keywordHits[kw] ?? 0;
            return (
              <span
                key={kw}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  fontSize: 13,
                  borderRadius: 14,
                  background: 'var(--accent-soft, #e8f0fe)',
                  color: 'var(--accent, #1a73e8)',
                  border: '1px solid var(--accent-border, #c5d8fb)',
                }}
              >
                {kw}
                {hits > 0 && <span style={{ fontSize: 11, opacity: 0.75 }}>({hits})</span>}
                <button
                  onClick={() => onRemoveKeyword(kw)}
                  aria-label={`Remove keyword ${kw} from ${group.label}`}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                    lineHeight: 1,
                    color: 'inherit',
                    opacity: 0.6,
                    fontSize: 14,
                  }}
                >
                  x
                </button>
              </span>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: 6 }}>
        <input
          type="text"
          value={addInput}
          onChange={e => setAddInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') submitAdd(); }}
          placeholder={`Add to "${group.label}"`}
          aria-label={`Add keyword to ${group.label}`}
          style={{
            flex: 1,
            padding: '5px 10px',
            fontSize: 12,
            border: '1px solid var(--border, #ddd)',
            borderRadius: 6,
            background: 'var(--bg-input, #fff)',
            color: 'var(--text, #333)',
          }}
        />
        <button
          onClick={submitAdd}
          style={{
            padding: '5px 12px',
            fontSize: 12,
            borderRadius: 6,
            border: '1px solid var(--border, #ddd)',
            background: 'var(--bg-secondary, #f5f5f5)',
            cursor: 'pointer',
            color: 'var(--text, #333)',
          }}
        >
          Add
        </button>
      </div>
    </div>
  );
}

/* ----- Focus check-in ----- */

type FocusSaveStatus = 'idle' | 'saving' | 'saved';

const FOCUS_CATEGORY_OPTIONS: { value: FocusCategory; label: string }[] = [
  { value: 'distracting', label: 'Distracting' },
  { value: 'work', label: 'Work' },
  { value: 'neutral', label: 'Neutral' },
];

const timeInputStyle: React.CSSProperties = {
  border: '1px solid var(--rule-2)',
  borderRadius: 8,
  background: 'var(--card)',
  height: 40,
  boxSizing: 'border-box',
  padding: '0 10px',
  font: 'inherit',
  fontSize: 13,
  color: 'var(--ink)',
};

function downloadText(text: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function fetchFocusStatus(): Promise<FocusStatus | null> {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'get_focus_status' });
    return res?.ok ? (res.data as FocusStatus) : null;
  } catch {
    return null;
  }
}

function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function describeFocusStatus(st: FocusStatus | null, enabled: boolean): string {
  if (!enabled) return 'Tracking is off, so no check-in runs.';
  if (!st) return 'Status not available.';
  const parts: string[] = [];
  if (st.permission !== 'granted') parts.push('Chrome blocks notifications from ScrollLearn.');
  parts.push(st.nextCheckinAt ? `Next check-in at ${clockTime(st.nextCheckinAt)}.` : 'No check-in is scheduled.');
  const last = st.lastResult;
  if (last) {
    const verb = last.outcome === 'shown' ? 'shown' : last.outcome === 'skipped' ? 'skipped' : 'failed';
    parts.push(`Last check-in (${clockTime(last.at)}) ${verb}: ${last.detail}.`);
  }
  return parts.join(' ');
}

function FocusSection({
  s,
  patch,
  status,
}: {
  s: SettingsType;
  patch: (p: Partial<SettingsType>) => void;
  status: FocusSaveStatus;
}) {
  const confirm = useConfirm();
  const [notifyStatus, setNotifyStatus] = useState<FocusStatus | null>(null);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      void fetchFocusStatus().then(st => {
        if (!cancelled) setNotifyStatus(st);
      });
    };
    load();
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && changes[STORAGE_KEYS.FOCUS_CHECKIN]) load();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      cancelled = true;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, [s.focusEnabled, s.focusIntervalMin]);

  async function sendTest() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'focus_test_notification' });
      setTestMsg(
        res?.ok
          ? 'Sent. If you see nothing, your system hides Chrome notifications.'
          : `Chrome refused it: ${res?.error ?? 'unknown error'}`,
      );
    } catch (error) {
      setTestMsg(`Could not reach the extension: ${String(error)}`);
    }
  }
  const [domainInput, setDomainInput] = useState('');
  const [domainCategory, setDomainCategory] = useState<FocusCategory>('distracting');
  const [domainError, setDomainError] = useState<string | null>(null);
  const [ruleDomain, setRuleDomain] = useState('');
  const [ruleCategory, setRuleCategory] = useState<FocusCategory>('work');
  const [ruleFrom, setRuleFrom] = useState('09:00');
  const [ruleTo, setRuleTo] = useState('18:00');
  const [ruleError, setRuleError] = useState<string | null>(null);
  const [dataMsg, setDataMsg] = useState<string | null>(null);

  function moveDomain(domain: string, category: FocusCategory) {
    patch(setFocusDomainCategory(s, domain, category));
  }

  function addDomain() {
    const domain = normalizeDomainInput(domainInput);
    if (!domain) {
      setDomainError('Enter a domain such as discord.com');
      return;
    }
    setDomainError(null);
    setDomainInput('');
    moveDomain(domain, domainCategory);
  }

  function addRule() {
    const domain = normalizeDomainInput(ruleDomain);
    if (!domain) {
      setRuleError('Enter a domain such as discord.com');
      return;
    }
    setRuleError(null);
    setRuleDomain('');
    patch({ focusTimeRules: [...s.focusTimeRules, { domain, category: ruleCategory, from: ruleFrom, to: ruleTo }] });
  }

  async function exportData(format: 'csv' | 'json') {
    const res = await chrome.runtime.sendMessage({ type: 'focus_export', format });
    if (!res?.ok) {
      setDataMsg(res?.error ?? 'Export failed');
      return;
    }
    const stamp = new Date().toISOString().slice(0, 10);
    downloadText(
      String(res.data),
      `scrolllearn-focus-${stamp}.${format}`,
      format === 'csv' ? 'text/csv' : 'application/json',
    );
    setDataMsg(null);
  }

  async function deleteAll() {
    const ok = await confirm({
      title: 'Delete all focus data',
      message: 'Delete every recorded minute of browsing time? Your focus settings and category lists stay. This cannot be undone.',
      confirmLabel: 'Delete focus data',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await chrome.runtime.sendMessage({ type: 'focus_delete_all' });
    setDataMsg(res?.ok ? 'All focus data deleted.' : (res?.error ?? 'Delete failed'));
  }

  const pillList = (domains: string[]) => (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {domains.length === 0 && <li style={{ fontSize: 12, color: 'var(--ink-4)' }}>None</li>}
      {domains.map(d => (
        <li key={d}>
          <span className="pill" style={{ paddingRight: 6, gap: 4 }}>
            {d}
            <button
              type="button"
              onClick={() => moveDomain(d, 'neutral')}
              aria-label={`Remove ${d}`}
              style={{ background: 'transparent', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
            >x</button>
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <Section style={{ marginTop: 48 }}
        num="H"
        label="Focus check-in"
        count={status === 'saved' ? 'AUTO-SAVED' : status === 'saving' ? 'SAVING...' : 'LOCAL ONLY'}>
      <div className="card-flat" style={{ padding: '4px 28px' }}>
        <Row
          label="Track browsing focus"
          hint="Counts time on the active tab of the focused window, plus active tabs that play audio. Browser pages such as the new tab page and this dashboard do not count. Stores domains and cleaned page titles (see Page titles below) on this device only, and sends nothing over the network."
        >
          <ToggleControl on={s.focusEnabled} onClick={() => patch({ focusEnabled: !s.focusEnabled })} ariaLabel="Track browsing focus" />
        </Row>
        <Row
          label="Notification status"
          hint={
            <>
              {describeFocusStatus(notifyStatus, s.focusEnabled)}
              {testMsg && <> {testMsg}</>}
              <br />
              If the test does not appear on macOS, open System Settings, then Notifications, then Google Chrome, and allow
              notifications. Do Not Disturb and Focus modes also hide them.
            </>
          }
        >
          <button type="button" className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => void sendTest()}>
            Send test notification
          </button>
        </Row>
        <Row label="Check-in interval" hint="A notification at the end of every window. Windows align to the clock, for example :00, :15, :30 and :45.">
          <StyledSelect<string>
            value={String(s.focusIntervalMin)}
            onChange={v => {
              const n = Number(v);
              patch({ focusIntervalMin: n, focusThresholdMin: Math.min(s.focusThresholdMin, n) });
            }}
            options={FOCUS_INTERVALS.map(n => ({ value: String(n), label: `${n} min` }))}
          />
        </Row>
        <Row label="Alert threshold" hint="Distracting minutes in one window that make the check-in a warning. 0 makes every window a warning.">
          <Stepper
            value={s.focusThresholdMin}
            unit="min"
            min={0}
            max={s.focusIntervalMin}
            onChange={n => patch({ focusThresholdMin: n })}
          />
        </Row>
        <Row label="Idle timeout" hint="No input for this long stops focused time. A playing video still counts; a locked screen stops everything.">
          <Stepper value={s.focusIdleTimeoutSec} unit="sec" min={15} max={300} step={15} onChange={n => patch({ focusIdleTimeoutSec: n })} />
        </Row>
        <Row label="Escalation" hint="When 2 windows in a row are over the threshold, the notification stays until you click it.">
          <ToggleControl on={s.focusEscalation} onClick={() => patch({ focusEscalation: !s.focusEscalation })} ariaLabel="Escalation" />
        </Row>
        <Row label="Hourly summary" hint="Every hour: active time, time per category and the top 3 domains, also when you were not distracted.">
          <ToggleControl on={s.focusHourlySummary} onClick={() => patch({ focusHourlySummary: !s.focusHourlySummary })} ariaLabel="Hourly summary" />
        </Row>
        <Row label='Ask "What did you do?" first' hint="The check-in first asks you to guess, then shows the real numbers.">
          <ToggleControl on={s.focusAskFirst} onClick={() => patch({ focusAskFirst: !s.focusAskFirst })} ariaLabel="Ask first" />
        </Row>
        <Row
          label="Track incognito"
          hint="Also count incognito tabs. Chrome only shows them to the extension when Allow in Incognito is on in chrome://extensions."
        >
          <ToggleControl on={s.focusTrackIncognito} onClick={() => patch({ focusTrackIncognito: !s.focusTrackIncognito })} ariaLabel="Track incognito" />
        </Row>
        <Row label="Data retention" hint="Days of focus history to keep. Older days are deleted automatically.">
          <Stepper
            value={s.focusRetentionDays}
            unit="days"
            min={7}
            max={365}
            step={s.focusRetentionDays < 30 ? 1 : 15}
            onChange={n => patch({ focusRetentionDays: n, focusTitleRetentionDays: Math.min(s.focusTitleRetentionDays, n) })}
          />
        </Row>
        <Row label="Quiet hours" hint="No check-in or hourly notifications inside these ranges. Tracking continues." last={s.focusQuietHours.length === 0}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '8px 14px', fontSize: 12 }}
            onClick={() => patch({ focusQuietHours: [...s.focusQuietHours, { from: '22:00', to: '07:00' }] })}
          >
            Add range
          </button>
        </Row>
        {s.focusQuietHours.length > 0 && (
          <div style={{ padding: '0 0 16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {s.focusQuietHours.map((r, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end' }}>
                <input
                  type="time"
                  value={r.from}
                  style={timeInputStyle}
                  aria-label="Quiet from"
                  onChange={e => patch({ focusQuietHours: s.focusQuietHours.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)) })}
                />
                <span style={{ color: 'var(--ink-3)' }}>to</span>
                <input
                  type="time"
                  value={r.to}
                  style={timeInputStyle}
                  aria-label="Quiet to"
                  onChange={e => patch({ focusQuietHours: s.focusQuietHours.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)) })}
                />
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: '6px 10px', fontSize: 12 }}
                  onClick={() => patch({ focusQuietHours: s.focusQuietHours.filter((_, j) => j !== i) })}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
        <Row
          label="Categories"
          hint="A listed domain also covers its subdomains. Anything not listed is Neutral. To move a domain to the other list, add it again with the other category. A change applies from the next check-in window."
          stacked
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <FieldInput value={domainInput} onChange={setDomainInput} placeholder="discord.com" alignLeft />
            <StyledSelect<FocusCategory>
              value={domainCategory}
              onChange={setDomainCategory}
              options={FOCUS_CATEGORY_OPTIONS.filter(o => o.value !== 'neutral')}
            />
            <button type="button" onClick={addDomain} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
              Add
            </button>
          </div>
        </Row>
        <div style={{ padding: '14px 0', borderBottom: '1px solid var(--rule)' }}>
          {domainError && <div className="mono" style={{ fontSize: 11, color: 'var(--rose)', marginBottom: 8 }}>{domainError}</div>}
          <div className="eyebrow" style={{ marginBottom: 8 }}>Distracting</div>
          {pillList(s.focusDistractingDomains)}
          <div className="eyebrow" style={{ margin: '14px 0 8px' }}>Work</div>
          {pillList(s.focusWorkDomains)}
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={() => patch({ focusDistractingDomains: [...DEFAULT_FOCUS_DISTRACTING_DOMAINS] })}
            >
              Reset Distracting list
            </button>
          </div>
        </div>
        <Row
          label="Time-of-day rules"
          hint="Give a domain another category inside a daily time range, for example discord.com is Work from 09:00 to 18:00. Rules win over the lists."
          last={s.focusTimeRules.length === 0 && !ruleError}
          stacked
        >
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <FieldInput value={ruleDomain} onChange={setRuleDomain} placeholder="discord.com" alignLeft />
            <StyledSelect<FocusCategory> value={ruleCategory} onChange={setRuleCategory} options={FOCUS_CATEGORY_OPTIONS} />
            <input type="time" value={ruleFrom} onChange={e => setRuleFrom(e.target.value)} style={timeInputStyle} aria-label="Rule from" />
            <span style={{ color: 'var(--ink-3)' }}>to</span>
            <input type="time" value={ruleTo} onChange={e => setRuleTo(e.target.value)} style={timeInputStyle} aria-label="Rule to" />
            <button type="button" onClick={addRule} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
              Add rule
            </button>
          </div>
        </Row>
        {(ruleError || s.focusTimeRules.length > 0) && (
          <div style={{ padding: '0 0 16px' }}>
            {ruleError && <div className="mono" style={{ fontSize: 11, color: 'var(--rose)', marginBottom: 8 }}>{ruleError}</div>}
            {s.focusTimeRules.map((r, i) => (
              <div key={`${r.domain}-${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', fontSize: 13 }}>
                <span>
                  <span className="mono">{r.domain}</span> is {FOCUS_CATEGORY_OPTIONS.find(o => o.value === r.category)?.label} from{' '}
                  <span className="mono">{r.from}</span> to <span className="mono">{r.to}</span>
                </span>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: '4px 10px', fontSize: 12 }}
                  onClick={() => patch({ focusTimeRules: s.focusTimeRules.filter((_, j) => j !== i) })}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <FocusTitlesCard s={s} patch={patch} />

      <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
        <Row label="Export focus data" hint="Hourly totals per domain and category, as CSV for a spreadsheet or JSON for a backup.">
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => void exportData('csv')}>
              CSV
            </button>
            <button type="button" className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => void exportData('json')}>
              JSON
            </button>
          </div>
        </Row>
        <Row
          label="Delete focus data"
          hint={dataMsg ?? 'Deletes all recorded browsing time from this device. Settings and category lists stay.'}
          last
        >
          <button
            type="button"
            onClick={() => void deleteAll()}
            className="btn"
            style={{ background: 'transparent', color: 'var(--rose)', border: '1px solid var(--rose)', padding: '10px 18px' }}
          >
            Delete all focus data
          </button>
        </Row>
      </div>
    </Section>
  );
}

const TITLE_RULE_KINDS: { value: FocusTitleRuleKind; label: string }[] = [
  { value: 'domain', label: 'Domain: hide title' },
  { value: 'url', label: 'URL pattern: hide title' },
  { value: 'title', label: 'Title pattern: redact text' },
];

const TITLE_RULE_PLACEHOLDER: Record<FocusTitleRuleKind, string> = {
  domain: '*.mybank.com',
  url: 'mail.google.com/mail/*',
  title: 'project\\s+falcon',
};

function ruleSummary(rule: FocusTitleRule): string {
  if (rule.kind === 'domain') return 'Hides titles on this domain and its subdomains';
  if (rule.kind === 'url') return 'Hides titles on matching URLs';
  return `Replaces matches with ${rule.replacement ?? '[redacted]'}`;
}

function FocusTitlesCard({ s, patch }: { s: SettingsType; patch: (p: Partial<SettingsType>) => void }) {
  const confirm = useConfirm();
  const rules = s.focusTitleRules ?? [];
  const [kind, setKind] = useState<FocusTitleRuleKind>('domain');
  const [pattern, setPattern] = useState('');
  const [replacement, setReplacement] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ruleErr, setRuleErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [sampleTitle, setSampleTitle] = useState('');
  const [sampleUrl, setSampleUrl] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const draftErr = pattern.trim() ? validateTitleRule({ kind, pattern }) : null;
  const draft: FocusTitleRule | null =
    pattern.trim() && !draftErr
      ? {
          id: editingId ?? 'draft',
          kind,
          pattern: pattern.trim(),
          enabled: true,
          ...(kind === 'title' && replacement ? { replacement } : {}),
        }
      : null;
  const previewRules = draft
    ? editingId
      ? rules.map(r => (r.id === editingId ? draft : r))
      : [...rules, draft]
    : rules;
  const preview = sampleTitle.trim() ? previewTitle(sampleTitle, sampleUrl, previewRules) : null;

  function resetForm() {
    setPattern('');
    setReplacement('');
    setEditingId(null);
    setRuleErr(null);
  }

  async function saveRule() {
    const err = validateTitleRule({ kind, pattern });
    if (err) {
      setRuleErr(err);
      return;
    }
    const existing = editingId ? rules.find(r => r.id === editingId) : undefined;
    const rule: FocusTitleRule = {
      id: editingId ?? newTitleRuleId(),
      kind,
      pattern: pattern.trim(),
      enabled: existing?.enabled ?? true,
      ...(kind === 'title' && replacement ? { replacement } : {}),
    };
    patch({ focusTitleRules: editingId ? rules.map(r => (r.id === editingId ? rule : r)) : [...rules, rule] });
    const isNew = !editingId;
    resetForm();
    setMsg(null);
    if (!isNew) return;
    // PT-12: stored titles have no URL, so a URL rule can only apply forward.
    if (rule.kind === 'url') {
      setMsg('Rule added. URL rules apply to new titles only, because URLs are never stored.');
      return;
    }
    const ok = await confirm({
      title: 'Apply to stored titles?',
      message: 'The rule applies to new titles from now on. Also rewrite the titles that are already stored? This cannot be undone.',
      confirmLabel: 'Apply to stored titles',
      cancelLabel: 'New titles only',
    });
    if (!ok) {
      setMsg('Rule added. It applies to new titles.');
      return;
    }
    try {
      const res = await chrome.runtime.sendMessage({ type: 'focus_apply_title_rule', rule });
      setMsg(res?.ok ? `Rule added and applied to ${Number(res.data)} stored days.` : `Could not apply: ${res?.error ?? 'unknown error'}`);
    } catch (error) {
      setMsg(`Could not apply: ${String(error)}`);
    }
  }

  function editRule(rule: FocusTitleRule) {
    setEditingId(rule.id);
    setKind(rule.kind);
    setPattern(rule.pattern);
    setReplacement(rule.replacement ?? '');
    setRuleErr(null);
  }

  function restoreDefaults() {
    const custom = rules.filter(r => !DEFAULT_FOCUS_TITLE_RULES.some(d => d.id === r.id));
    patch({ focusTitleRules: [...DEFAULT_FOCUS_TITLE_RULES.map(r => ({ ...r })), ...custom] });
    setMsg('Default rules restored. Your own rules stay.');
  }

  async function importRules(file: File) {
    const parsed = parseTitleRulesFile(await file.text());
    if (!parsed) {
      setMsg('This file is not a rules file.');
      return;
    }
    const ok = await confirm({
      title: 'Replace redaction rules',
      message: `Replace your ${rules.length} rules with the ${parsed.rules.length} rules in this file?${
        parsed.skipped > 0 ? ` ${parsed.skipped} rules in the file are not valid and are skipped.` : ''
      }`,
      confirmLabel: 'Replace rules',
    });
    if (!ok) return;
    patch({ focusTitleRules: parsed.rules });
    setMsg(`Imported ${parsed.rules.length} rules.`);
  }

  const smallBtn: React.CSSProperties = { padding: '4px 10px', fontSize: 12 };

  return (
    <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
      <Row
        label="Page titles in notifications"
        hint="Show the top page title next to each domain in check-in and hourly notifications. Off by default, because a notification can show during a screen share."
      >
        <ToggleControl
          on={s.focusTitlesInNotifications}
          onClick={() => patch({ focusTitlesInNotifications: !s.focusTitlesInNotifications })}
          ariaLabel="Page titles in notifications"
        />
      </Row>
      <Row label="Title retention" hint="Days of page titles to keep. Titles are kept for a shorter time than domain totals.">
        <Stepper
          value={clampTitleRetention(s.focusTitleRetentionDays, s.focusRetentionDays)}
          unit="days"
          min={7}
          max={s.focusRetentionDays}
          step={s.focusTitleRetentionDays < 30 ? 1 : 15}
          onChange={n => patch({ focusTitleRetentionDays: n })}
        />
      </Row>
      <Row
        label="Redaction rules"
        hint="Rules run before a title is stored, so hidden text never reaches storage. Time still counts under the domain. Incognito titles are never stored."
        stacked
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, width: '100%' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <StyledSelect<FocusTitleRuleKind> value={kind} onChange={setKind} options={TITLE_RULE_KINDS} />
            <FieldInput value={pattern} onChange={setPattern} placeholder={TITLE_RULE_PLACEHOLDER[kind]} mono alignLeft />
            {kind === 'title' && (
              <FieldInput value={replacement} onChange={setReplacement} placeholder="[redacted]" alignLeft />
            )}
            <button type="button" onClick={() => void saveRule()} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
              {editingId ? 'Save rule' : 'Add rule'}
            </button>
            {editingId && (
              <button type="button" onClick={resetForm} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
                Cancel
              </button>
            )}
          </div>
          {(ruleErr || draftErr) && (
            <div className="mono" style={{ fontSize: 11, color: 'var(--rose)' }}>{ruleErr ?? draftErr}</div>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="eyebrow">Test</span>
            <FieldInput value={sampleTitle} onChange={setSampleTitle} placeholder="Sample title" alignLeft />
            <FieldInput value={sampleUrl} onChange={setSampleUrl} placeholder="Sample URL (optional)" mono alignLeft />
          </div>
          {sampleTitle.trim() && (
            <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
              {draft ? 'With this rule, stored as: ' : 'Stored as: '}
              {preview === null ? <em>no title</em> : <span className="mono">{preview}</span>}
            </div>
          )}
        </div>
      </Row>
      <div style={{ padding: '4px 0 16px' }}>
        {msg && <div style={{ fontSize: 12, color: 'var(--ink-3)', marginBottom: 8 }}>{msg}</div>}
        {rules.length === 0 && <div style={{ fontSize: 12, color: 'var(--ink-4)' }}>No rules. Every title is stored after cleaning.</div>}
        {rules.map(rule => (
          <div
            key={rule.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '6px 0',
              borderTop: '1px solid var(--rule)',
              fontSize: 13,
              opacity: rule.enabled ? 1 : 0.55,
            }}
          >
            <span className="eyebrow" style={{ width: 52, flexShrink: 0 }}>{rule.kind}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="mono" style={{ wordBreak: 'break-all' }}>{rule.pattern}</span>
              <span style={{ display: 'block', fontSize: 11, color: 'var(--ink-4)' }}>{ruleSummary(rule)}</span>
            </span>
            <button
              type="button"
              className="btn btn-ghost"
              style={smallBtn}
              onClick={() => patch({ focusTitleRules: rules.map(r => (r.id === rule.id ? { ...r, enabled: !r.enabled } : r)) })}
            >
              {rule.enabled ? 'On' : 'Off'}
            </button>
            <button type="button" className="btn btn-ghost" style={smallBtn} onClick={() => editRule(rule)}>
              Edit
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={smallBtn}
              aria-label={`Remove rule ${rule.pattern}`}
              onClick={() => {
                if (editingId === rule.id) resetForm();
                patch({ focusTitleRules: rules.filter(r => r.id !== rule.id) });
              }}
            >
              x
            </button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }} onClick={restoreDefaults}>
            Restore default rules
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 12px', fontSize: 12 }}
            onClick={() => downloadText(titleRulesToJson(rules), 'scrolllearn-title-rules.json', 'application/json')}
          >
            Export rules
          </button>
          <button type="button" className="btn btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => fileRef.current?.click()}>
            Import rules
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            style={{ display: 'none' }}
            onChange={e => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importRules(file);
            }}
          />
        </div>
      </div>
    </div>
  );
}

/* ----- Settings ----- */

function BackupExportRow() {
  const [includeKeys, setIncludeKeys] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportNow() {
    setBusy(true);
    setError(null);
    try {
      const { json, fileName } = await exportBackupFile({ includeApiKeys: includeKeys });
      downloadText(json, fileName, 'application/json');
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Row
      label="Export backup"
      stacked
      hint={
        <>
          One JSON file with cards, decks, notes, notebooks, settings and PDF highlights. Import it in Learn Desk on the iPad (Settings, Data and backup).
          {error && <span style={{ display: 'block', marginTop: 6, color: 'var(--rose)' }}>Export failed: {error}</span>}
        </>
      }
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <button type="button" onClick={exportNow} disabled={busy} className="btn btn-ghost" style={{ padding: '10px 18px' }}>
          {busy ? 'Exporting...' : 'Export backup'}
        </button>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-2)' }}>
          <input type="checkbox" checked={includeKeys} onChange={e => setIncludeKeys(e.target.checked)} />
          Include API keys (Gemini, ElevenLabs, Kokoro, Merriam-Webster)
        </label>
      </div>
    </Row>
  );
}

export default function Settings({ settings, onSave }: SettingsProps) {
  const confirm = useConfirm();
  const [localSettings, setLocalSettings] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [allowlistInput, setAllowlistInput] = useState('');
  const [allowlistError, setAllowlistError] = useState<string | null>(null);
  const [ignoreUrlInput, setIgnoreUrlInput] = useState('');
  const [ignoreUrlError, setIgnoreUrlError] = useState<string | null>(null);
  const [ignoreUrlAutoSaveStatus, setIgnoreUrlAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const ignoreUrlAutoSaveSkipFirst = useRef(true);
  const [messengerAutoSaveStatus, setMessengerAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const messengerAutoSaveSkipFirst = useRef(true);
  const [networkSignalsAutoSaveStatus, setNetworkSignalsAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const networkSignalsAutoSaveSkipFirst = useRef(true);
  const [feedLimitAutoSaveStatus, setFeedLimitAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const feedLimitAutoSaveSkipFirst = useRef(true);
  const [focusAutoSaveStatus, setFocusAutoSaveStatus] = useState<FocusSaveStatus>('idle');
  const focusAutoSaveSkipFirst = useRef(true);
  const [keywordInput, setKeywordInput] = useState('');
  const [noteAutoSaveStatus, setNoteAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const noteAutoSaveSkipFirst = useRef(true);
  const [aiAutoSaveStatus, setAiAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const aiAutoSaveSkipFirst = useRef(true);
  const geminiKeys = useMemo(() => parseApiKeys(localSettings.geminiApiKey), [localSettings.geminiApiKey]);
  const geminiKeyIds = useMemo(() => geminiKeys.map(hashApiKey), [geminiKeys]);
  const [keywordAutoSaveStatus, setKeywordAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const keywordAutoSaveSkipFirst = useRef(true);
  // Whether the user has granted "Allow access to file URLs" (required before
  // Chrome injects into any file:// page). Read-only here; only the user can
  // flip it from chrome://extensions.
  const [fileAccessAllowed, setFileAccessAllowed] = useState<boolean | null>(null);

  // Auto-save effects call onSave through this ref instead of taking it as a
  // dependency. If the parent ever passes an unstable onSave (fresh function
  // ref every render), the dep-array version of these effects would fire on
  // every App render and produce a SAVING / AUTO-SAVED spam loop the moment
  // the dashboard re-renders for any reason (storage live-sync, blocker hit,
  // etc.). The ref decouples effect re-runs from callback identity so the
  // effects only re-run when actual settings content changes.
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  // Sticky save-bar plumbing: when the editorial header's action buttons scroll
  // out of view, surface a compact bar pinned just below the dashboard nav.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const [headerOffset, setHeaderOffset] = useState<number>(132);
  const [showStickyBar, setShowStickyBar] = useState(false);

  // Measure the dashboard's sticky <header> so the sticky save-bar tucks in
  // exactly below it. ResizeObserver keeps it in sync if tabs wrap or the
  // viewport changes.
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const measure = () => setHeaderOffset(header.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  // Reveal the sticky bar once the in-flow action buttons leave the viewport
  // top. rootMargin offsets by the header height so the bar appears as soon as
  // the buttons would be hidden behind the nav, not when they leave the page.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const obs = new IntersectionObserver(
      entries => {
        const entry = entries[0];
        if (!entry) return;
        // boundingClientRect.top < 0 means we have scrolled past the sentinel.
        const scrolledPast = entry.boundingClientRect.top < headerOffset && !entry.isIntersecting;
        setShowStickyBar(scrolledPast);
      },
      { rootMargin: `-${headerOffset}px 0px 0px 0px`, threshold: 0 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [headerOffset]);

  useEffect(() => {
    if (noteAutoSaveSkipFirst.current) {
      noteAutoSaveSkipFirst.current = false;
      return;
    }
    setNoteAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        noteCaptureAllowlist: localSettings.noteCaptureAllowlist,
        noteCaptureAllSites: localSettings.noteCaptureAllSites,
        noteCaptureLocalFiles: localSettings.noteCaptureLocalFiles,
        noteMinLength: localSettings.noteMinLength,
        noteRetentionDays: localSettings.noteRetentionDays,
        noteTranslateDirection: localSettings.noteTranslateDirection,
        noteAutoTranslate: localSettings.noteAutoTranslate,
        noteToastDurationSeconds: localSettings.noteToastDurationSeconds,
      });
      setNoteAutoSaveStatus('saved');
      setTimeout(() => setNoteAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [
    localSettings.noteCaptureAllowlist,
    localSettings.noteCaptureAllSites,
    localSettings.noteCaptureLocalFiles,
    localSettings.noteMinLength,
    localSettings.noteRetentionDays,
    localSettings.noteTranslateDirection,
    localSettings.noteAutoTranslate,
    localSettings.noteToastDurationSeconds,
  ]);

  // Read the file-scheme access grant once so the Note capture section can
  // surface whether local-file capture will actually work.
  useEffect(() => {
    try {
      chrome.extension.isAllowedFileSchemeAccess(setFileAccessAllowed);
    } catch {
      setFileAccessAllowed(false);
    }
  }, []);

  // Auto-save AI provider fields. Without this the user has to remember to
  // click Save changes after pasting a key, and Generate quiz silently falls
  // back to the browser path because storage still reads geminiApiKey: ''.
  useEffect(() => {
    if (aiAutoSaveSkipFirst.current) {
      aiAutoSaveSkipFirst.current = false;
      return;
    }
    setAiAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        geminiApiKey: localSettings.geminiApiKey,
        geminiPersonalContext: localSettings.geminiPersonalContext,
        geminiPreferredModel: localSettings.geminiPreferredModel,
        geminiAutoStrategy: localSettings.geminiAutoStrategy,
      });
      setAiAutoSaveStatus('saved');
      setTimeout(() => setAiAutoSaveStatus('idle'), 1500);
    }, 600);
    return () => clearTimeout(timer);
  }, [
    localSettings.geminiApiKey,
    localSettings.geminiPersonalContext,
    localSettings.geminiPreferredModel,
    localSettings.geminiAutoStrategy,
  ]);

  // Auto-save keyword filter fields. Without this, adding a keyword (Enter,
  // Add button, quick-add preset, AI Suggest, group toggle, group rename)
  // only mutates local state until the user remembers to click Save
  // changes, so the content blocker keeps reading the old list and never
  // hides the new term. storage.saveSettings recomputes blockedKeywords
  // from keywordGroups, so we don't ship the flat list here -- groups own
  // the truth.
  //
  // IMPORTANT: keywordHits is intentionally NOT in this effect. The content
  // blocker writes hits to chrome.storage on every blocked post, the
  // dashboard's storage.onChanged listener live-syncs them into
  // localSettings, and watching that field here would (a) spam a save on
  // every blocked post (status flickers SAVING / AUTO-SAVED endlessly) and
  // (b) race with the blocker -- the dashboard's stale hits would overwrite
  // the blocker's freshly incremented counts. Hits are blocker-owned;
  // storage.saveSettings prunes stale entries against keywordGroups on its
  // own, so leaving keywordHits out of the payload is correct.
  useEffect(() => {
    if (keywordAutoSaveSkipFirst.current) {
      keywordAutoSaveSkipFirst.current = false;
      return;
    }
    setKeywordAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        hideByKeyword: localSettings.hideByKeyword,
        keywordGroups: localSettings.keywordGroups,
        aiQualityFilter: localSettings.aiQualityFilter,
      });
      setKeywordAutoSaveStatus('saved');
      setTimeout(() => setKeywordAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [
    localSettings.hideByKeyword,
    localSettings.keywordGroups,
    localSettings.aiQualityFilter,
  ]);

  // Auto-save blockerIgnoredUrls so adding/removing a URL takes effect on the
  // user's open Facebook tab without an extra click on Save changes.
  useEffect(() => {
    if (ignoreUrlAutoSaveSkipFirst.current) {
      ignoreUrlAutoSaveSkipFirst.current = false;
      return;
    }
    setIgnoreUrlAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        blockerIgnoredUrls: localSettings.blockerIgnoredUrls,
      });
      setIgnoreUrlAutoSaveStatus('saved');
      setTimeout(() => setIgnoreUrlAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [localSettings.blockerIgnoredUrls]);

  // Auto-save the Messenger look so an open Messenger tab restyles live.
  useEffect(() => {
    if (messengerAutoSaveSkipFirst.current) {
      messengerAutoSaveSkipFirst.current = false;
      return;
    }
    setMessengerAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        messengerFocusMode: localSettings.messengerFocusMode,
        messengerTheme: localSettings.messengerTheme,
        messengerHideChatList: localSettings.messengerHideChatList,
      });
      setMessengerAutoSaveStatus('saved');
      setTimeout(() => setMessengerAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [localSettings.messengerFocusMode, localSettings.messengerTheme, localSettings.messengerHideChatList]);

  // Auto-save the feed-data kill switch so an open Facebook tab stops (or
  // starts) using network signals without an extra Save click.
  useEffect(() => {
    if (networkSignalsAutoSaveSkipFirst.current) {
      networkSignalsAutoSaveSkipFirst.current = false;
      return;
    }
    setNetworkSignalsAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({ blockerNetworkSignals: localSettings.blockerNetworkSignals });
      setNetworkSignalsAutoSaveStatus('saved');
      setTimeout(() => setNetworkSignalsAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [localSettings.blockerNetworkSignals]);

  // Auto-save the feed time limit so an open Facebook tab locks (or unlocks)
  // without an extra Save click.
  useEffect(() => {
    if (feedLimitAutoSaveSkipFirst.current) {
      feedLimitAutoSaveSkipFirst.current = false;
      return;
    }
    setFeedLimitAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current({
        feedLimitEnabled: localSettings.feedLimitEnabled,
        feedLimitMinutes: localSettings.feedLimitMinutes,
        feedPauseHours: localSettings.feedPauseHours,
        feedPauseStyle: localSettings.feedPauseStyle,
      });
      setFeedLimitAutoSaveStatus('saved');
      setTimeout(() => setFeedLimitAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [localSettings.feedLimitEnabled, localSettings.feedLimitMinutes, localSettings.feedPauseHours, localSettings.feedPauseStyle]);

  // The popup can mark a domain while this page is open. Take its lists so a
  // later auto-save here does not write the old lists back.
  const focusListsKey = JSON.stringify([settings.focusDistractingDomains, settings.focusWorkDomains]);
  const lastFocusListsKey = useRef(focusListsKey);
  useEffect(() => {
    // Any other save also reloads the prop; only a real list change counts.
    if (lastFocusListsKey.current === focusListsKey) return;
    lastFocusListsKey.current = focusListsKey;
    const [distracting, work] = JSON.parse(focusListsKey) as [string[], string[]];
    setLocalSettings(prev => ({ ...prev, focusDistractingDomains: distracting, focusWorkDomains: work }));
  }, [focusListsKey]);

  // Auto-save focus check-in, so the next check-in window already uses it.
  const focusPatch: Partial<SettingsType> = {
    focusEnabled: localSettings.focusEnabled,
    focusIntervalMin: localSettings.focusIntervalMin,
    focusThresholdMin: localSettings.focusThresholdMin,
    focusIdleTimeoutSec: localSettings.focusIdleTimeoutSec,
    focusEscalation: localSettings.focusEscalation,
    focusHourlySummary: localSettings.focusHourlySummary,
    focusQuietHours: localSettings.focusQuietHours,
    focusTrackIncognito: localSettings.focusTrackIncognito,
    focusRetentionDays: localSettings.focusRetentionDays,
    focusAskFirst: localSettings.focusAskFirst,
    focusDistractingDomains: localSettings.focusDistractingDomains,
    focusWorkDomains: localSettings.focusWorkDomains,
    focusTimeRules: localSettings.focusTimeRules,
    focusTitlesInNotifications: localSettings.focusTitlesInNotifications,
    focusTitleRules: localSettings.focusTitleRules,
    focusTitleRetentionDays: localSettings.focusTitleRetentionDays,
  };
  const focusPatchKey = JSON.stringify(focusPatch);
  useEffect(() => {
    if (focusAutoSaveSkipFirst.current) {
      focusAutoSaveSkipFirst.current = false;
      return;
    }
    setFocusAutoSaveStatus('saving');
    const timer = setTimeout(async () => {
      await onSaveRef.current(JSON.parse(focusPatchKey) as Partial<SettingsType>);
      setFocusAutoSaveStatus('saved');
      setTimeout(() => setFocusAutoSaveStatus('idle'), 1500);
    }, 400);
    return () => clearTimeout(timer);
  }, [focusPatchKey]);

  async function handleSave() {
    setSaving(true);
    setSaved(false);
    try {
      await onSave(localSettings);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  async function handleResetDefaults() {
    const ok = await confirm({
      title: 'Reset settings',
      message: 'Reset all settings to defaults? Note capture allowlist and active deck will be preserved.',
      confirmLabel: 'Reset',
    });
    if (!ok) return;
    setLocalSettings(prev => ({
      ...DEFAULT_SETTINGS,
      activeDeckId: prev.activeDeckId,
      noteCaptureAllowlist: prev.noteCaptureAllowlist,
      noteCaptureAllSites: prev.noteCaptureAllSites,
    }));
  }

  function update<K extends keyof SettingsType>(key: K, value: SettingsType[K]) {
    setLocalSettings({ ...localSettings, [key]: value });
  }

  function toggle<K extends keyof SettingsType>(key: K) {
    update(key, !localSettings[key] as SettingsType[K]);
  }

  function isDomainEnabled(domain: string) {
    return localSettings.domainSettings[domain]?.enabled !== false;
  }

  function toggleDomain(domain: string) {
    setLocalSettings({
      ...localSettings,
      domainSettings: {
        ...localSettings.domainSettings,
        [domain]: { ...localSettings.domainSettings[domain], enabled: !isDomainEnabled(domain) },
      },
    });
  }

  // --- Keyword group helpers ---
  //
  // The grouped store (localSettings.keywordGroups) is the source of truth.
  // storage.saveSettings recomputes the flat blockedKeywords list from these
  // groups on every persist, so the content blocker keeps reading one flat
  // field and we never need to keep two lists in sync from the UI side.

  function setGroups(next: KeywordGroup[]) {
    setLocalSettings({ ...localSettings, keywordGroups: next });
  }

  // Find a group by case-insensitive label (used by quick-add preset buttons
  // and AI Suggest -- both want "extend if a topic group already exists,
  // otherwise create it").
  function findGroupByLabel(label: string): KeywordGroup | undefined {
    const norm = label.trim().toLowerCase();
    return localSettings.keywordGroups.find(g => g.label.trim().toLowerCase() === norm);
  }

  function addGroup(label: string): KeywordGroup {
    const cleaned = label.trim() || 'Untitled';
    const fresh: KeywordGroup = {
      id: newKeywordGroupId(),
      label: cleaned,
      enabled: true,
      keywords: [],
    };
    setGroups([...localSettings.keywordGroups, fresh]);
    return fresh;
  }

  function renameGroup(id: string, nextLabel: string) {
    const cleaned = nextLabel.trim() || 'Untitled';
    setGroups(localSettings.keywordGroups.map(g => g.id === id ? { ...g, label: cleaned } : g));
  }

  function deleteGroup(id: string) {
    setGroups(localSettings.keywordGroups.filter(g => g.id !== id));
  }

  function toggleGroup(id: string) {
    setGroups(localSettings.keywordGroups.map(g => g.id === id ? { ...g, enabled: !g.enabled } : g));
  }

  function addKeywordToGroup(groupId: string, raw: string) {
    const kw = raw.trim();
    if (!kw) return;
    const lower = kw.toLowerCase();
    setGroups(localSettings.keywordGroups.map(g => {
      if (g.id !== groupId) return g;
      if (g.keywords.some(k => k.toLowerCase() === lower)) return g;
      return { ...g, keywords: [...g.keywords, kw] };
    }));
  }

  function removeKeywordFromGroup(groupId: string, kw: string) {
    setGroups(localSettings.keywordGroups.map(g => {
      if (g.id !== groupId) return g;
      return { ...g, keywords: g.keywords.filter(k => k !== kw) };
    }));
  }

  // Add the preset's keywords to a same-named group, creating it on first use.
  // Idempotent and case-insensitive: clicking "+ Politics" twice never
  // duplicates a keyword, never creates two "Politics" groups.
  function addPreset(label: string, keywords: string[]) {
    const existing = findGroupByLabel(label);
    if (existing) {
      const existingLower = new Set(existing.keywords.map(k => k.toLowerCase()));
      const toAdd = keywords.filter(k => !existingLower.has(k.toLowerCase()));
      if (toAdd.length === 0) {
        // Nothing new to merge; just make sure the group is enabled so the
        // user's click feels acknowledged.
        if (!existing.enabled) toggleGroup(existing.id);
        return;
      }
      setGroups(localSettings.keywordGroups.map(g => {
        if (g.id !== existing.id) return g;
        return { ...g, enabled: true, keywords: [...g.keywords, ...toAdd] };
      }));
      return;
    }
    const fresh: KeywordGroup = {
      id: newKeywordGroupId(),
      label,
      enabled: true,
      keywords: [...keywords],
    };
    setGroups([...localSettings.keywordGroups, fresh]);
  }

  // AI Suggest hands us a topic + a list of fresh keywords. Drop them into a
  // group named after the topic (so the user can later mute that specific
  // topic without losing other AI-generated buckets).
  function addAiSuggestion(topic: string, keywords: string[]) {
    if (keywords.length === 0) return;
    addPreset(topic, keywords);
  }

  // AI Auto-group hands us a plan: each entry is { label, keywords[] }, where
  // `keywords` is a subset of the current "Uncategorized" group (already
  // narrowed by the parser to the verbatim input set). Apply the entire plan
  // in one setGroups call so the auto-save only fires once.
  //
  // Semantics:
  //   1. Each planned keyword is removed from "Uncategorized" (case-insensitive
  //      match against the planned set).
  //   2. For each plan entry, merge into an existing same-named group (case-
  //      insensitive on label) if one exists; otherwise create a fresh group.
  //      Existing groups stay enabled regardless; new groups start enabled.
  //   3. Keywords already present in the target group are deduped out.
  function applyAutoGroup(plan: { label: string; keywords: string[] }[]) {
    if (plan.length === 0) return;

    // Collect every keyword the plan touches so we can clear them out of
    // "Uncategorized" in one pass.
    const movedLower = new Set<string>();
    for (const g of plan) {
      for (const kw of g.keywords) movedLower.add(kw.toLowerCase());
    }
    if (movedLower.size === 0) return;

    let next = localSettings.keywordGroups;

    // Remove the moved keywords from any "Uncategorized" group (case-
    // insensitive label match).
    next = next.map(g => {
      if (g.label.trim().toLowerCase() !== 'uncategorized') return g;
      const remaining = g.keywords.filter(k => !movedLower.has(k.toLowerCase()));
      return remaining.length === g.keywords.length ? g : { ...g, keywords: remaining };
    });

    // Merge each plan entry into an existing same-named group or create a
    // new one. We rebuild `next` step-by-step rather than going through the
    // setGroups/findGroupByLabel pair so a single render pass sees the full
    // result.
    for (const planGroup of plan) {
      const label = planGroup.label.trim();
      if (!label || planGroup.keywords.length === 0) continue;
      const labelLower = label.toLowerCase();

      // Skip moving keywords back into "Uncategorized" -- if the model
      // labeled some keywords "Uncategorized" we leave them where they were.
      if (labelLower === 'uncategorized') continue;

      const existingIdx = next.findIndex(
        g => g.label.trim().toLowerCase() === labelLower,
      );
      if (existingIdx >= 0) {
        const existing = next[existingIdx];
        const existingLower = new Set(existing.keywords.map(k => k.toLowerCase()));
        const toAdd = planGroup.keywords.filter(k => !existingLower.has(k.toLowerCase()));
        if (toAdd.length === 0) continue;
        next = next.map((g, i) =>
          i === existingIdx
            ? { ...g, enabled: true, keywords: [...g.keywords, ...toAdd] }
            : g,
        );
      } else {
        next = [
          ...next,
          {
            id: newKeywordGroupId(),
            label,
            enabled: true,
            keywords: [...planGroup.keywords],
          },
        ];
      }
    }

    setGroups(next);
  }

  // Convenience for the inline "Add keyword" composer at the top of Section C.
  // Drops the keyword into a default "Uncategorized" group (creating it on
  // first use) so users who don't want to think about topic taxonomy can
  // still add a one-off keyword.
  function addKeyword(raw: string) {
    const kw = raw.trim();
    if (!kw) return;
    let group = findGroupByLabel('Uncategorized');
    if (!group) {
      group = addGroup('Uncategorized');
      // addGroup mutated state asynchronously via setLocalSettings; build the
      // next state by hand so the keyword lands in the new group in the same
      // render pass instead of waiting for a second render to see the group.
      const fresh: KeywordGroup = { ...group, keywords: [kw] };
      setGroups([...localSettings.keywordGroups, fresh]);
      return;
    }
    addKeywordToGroup(group.id, kw);
  }

  function addAllowlistDomain() {
    const entry = normalizeAllowlistInput(allowlistInput);
    if (!entry) {
      setAllowlistError(null);
      return;
    }
    const validation = validateAllowlistEntry(entry);
    if (validation === 'invalid-regex') {
      setAllowlistError('Invalid regex pattern');
      return;
    }
    if (localSettings.noteCaptureAllowlist.includes(entry)) {
      setAllowlistInput('');
      setAllowlistError(null);
      return;
    }
    setLocalSettings({
      ...localSettings,
      noteCaptureAllowlist: [...localSettings.noteCaptureAllowlist, entry],
    });
    setAllowlistInput('');
    setAllowlistError(null);
  }

  function removeAllowlistDomain(entry: string) {
    setLocalSettings({
      ...localSettings,
      noteCaptureAllowlist: localSettings.noteCaptureAllowlist.filter(d => d !== entry),
    });
  }

  function addIgnoredUrl() {
    const entry = normalizeIgnoreEntry(ignoreUrlInput);
    if (!entry) {
      setIgnoreUrlError(null);
      return;
    }
    const validation = validateIgnoreEntry(entry);
    if (validation === 'invalid-regex') {
      setIgnoreUrlError('Invalid regex pattern');
      return;
    }
    if (localSettings.blockerIgnoredUrls.includes(entry)) {
      setIgnoreUrlInput('');
      setIgnoreUrlError(null);
      return;
    }
    setLocalSettings({
      ...localSettings,
      blockerIgnoredUrls: [...localSettings.blockerIgnoredUrls, entry],
    });
    setIgnoreUrlInput('');
    setIgnoreUrlError(null);
  }

  function removeIgnoredUrl(entry: string) {
    setLocalSettings({
      ...localSettings,
      blockerIgnoredUrls: localSettings.blockerIgnoredUrls.filter(u => u !== entry),
    });
  }

  const activeSites = SUPPORTED_DOMAINS.filter(s => isDomainEnabled(s.domain)).length;
  const blockedToday = 27;
  const showAfter = String(localSettings.showAfterNPosts).padStart(2, ' ');

  const saveLabel = saving ? 'Saving…' : saved ? 'Saved' : 'Save changes';

  return (
    <div>
      <EditorialHeader
        kicker="05 · Settings"
        title={
          <>
            Calibrate the <span style={{ fontStyle: 'italic', color: 'var(--clay)' }}>quiet feed</span>.
          </>
        }
        sub="What the feed hides, how often quizzes appear, how strict your grader is."
        action={
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" onClick={handleResetDefaults} className="btn btn-ghost">Reset to defaults</button>
            <button type="button" onClick={handleSave} disabled={saving} className="btn btn-clay">
              {saveLabel}
            </button>
          </div>
        }
      />

      {/* Sentinel: tracks when the in-flow Save buttons have scrolled out of view. */}
      <div ref={sentinelRef} aria-hidden style={{ height: 0, marginTop: -1 }} />

      {/* Sticky save bar — slides in below the dashboard nav once the editorial
          header has scrolled away. Pointer-events disabled while hidden so it
          never blocks clicks underneath. */}
      <div
        role="toolbar"
        aria-label="Settings actions"
        style={{
          position: 'sticky',
          top: headerOffset,
          zIndex: 40,
          marginLeft: -24,
          marginRight: -24,
          padding: '10px 24px',
          background: 'rgba(245, 241, 235, 0.94)',
          backdropFilter: 'saturate(160%) blur(8px)',
          WebkitBackdropFilter: 'saturate(160%) blur(8px)',
          borderBottom: '1px solid var(--rule)',
          display: 'flex',
          justifyContent: 'flex-end',
          gap: 8,
          opacity: showStickyBar ? 1 : 0,
          transform: showStickyBar ? 'translateY(0)' : 'translateY(-8px)',
          transition: 'opacity 160ms ease, transform 160ms ease',
          pointerEvents: showStickyBar ? 'auto' : 'none',
        }}
      >
        <button type="button" onClick={handleResetDefaults} className="btn btn-ghost" style={{ padding: '6px 12px', fontSize: 12 }}>
          Reset to defaults
        </button>
        <button type="button" onClick={handleSave} disabled={saving} className="btn btn-clay" style={{ padding: '6px 14px', fontSize: 12 }}>
          {saveLabel}
        </button>
      </div>

      {/* === A · AI PROVIDER === */}
      <Section style={{ marginTop: 12 }}
          num="A"
          label="AI provider"
          count={
            aiAutoSaveStatus === 'saved' ? 'AUTO-SAVED'
            : aiAutoSaveStatus === 'saving' ? 'SAVING...'
            : localSettings.geminiApiKey ? 'API · LIVE'
            : 'BROWSER FALLBACK'
          }>
        <div className="card-flat" style={{ padding: '4px 28px' }}>
          <Row
            label="Gemini API keys"
            hint={
              <>
                Free keys from <span className="mono">aistudio.google.com/app/apikey</span>. Generate quiz, Ask, Shadow scripts, and pronunciation check then call the API directly with quota-aware model rotation. Empty falls back to driving <span className="mono">gemini.google.com</span> in a popup window.
                <span style={{ display: 'block', marginTop: 4 }}>
                  Press Add key for each extra key. Each key needs its own Google project, because the free quota is per project. When a key reaches its limit, the next request uses another key.
                  {geminiKeys.length > 0 && <> {geminiKeys.length === 1 ? '1 key saved.' : `${geminiKeys.length} keys saved.`}</>}
                </span>
              </>
            }
          >
            <FieldSecretList
              value={localSettings.geminiApiKey}
              onChange={v => update('geminiApiKey', v)}
              placeholder="AIza..."
            />
          </Row>
          <Row
            label="Default model"
            hint={
              <>
                Choose a model or let <span className="mono">Auto</span> rotate across the four free-tier flash models. Free quotas (RPD = requests per day) reset at midnight UTC.
              </>
            }
          >
            <StyledSelect<GeminiModelChoice>
              value={localSettings.geminiPreferredModel}
              onChange={v => update('geminiPreferredModel', v)}
              options={[
                { value: 'auto', label: 'Auto · pick by strategy' },
                ...GEMINI_API_MODELS.map(m => ({
                  value: m.id as GeminiModelChoice,
                  label: `${m.label} · ${m.rpd}/day`,
                })),
              ]}
            />
          </Row>
          {localSettings.geminiPreferredModel === 'auto' && (
            <Row
              label="Auto strategy"
              hint={
                <>
                  <strong>Prefer volume</strong> burns the 500-RPD lite pool first (~560 daily total). <strong>Prefer quality</strong> spends the flagship 20-RPD pools first for sharper answers, then falls back to lite.
                </>
              }
            >
              <ToggleControl
                on={localSettings.geminiAutoStrategy === 'quality'}
                onClick={() => update(
                  'geminiAutoStrategy',
                  (localSettings.geminiAutoStrategy === 'quality' ? 'volume' : 'quality') as GeminiAutoStrategy,
                )}
                label={{ on: 'Prefer quality', off: 'Prefer volume' }}
                ariaLabel="Auto strategy"
              />
            </Row>
          )}
          <Row
            label="Personal context"
            hint={
              <>
                Sent with every AI request (system instruction on API; prepended on first turn for browser fallback). Tell the tutor your name, mother tongue, target language and level, goals, and how you want feedback.
              </>
            }
          >
            <FieldTextarea
              value={localSettings.geminiPersonalContext}
              onChange={v => update('geminiPersonalContext', v)}
              placeholder={'Mother tongue: ...\nTarget language and level: ...\nGoal: ...\nFeedback style: ...'}
              rows={6}
            />
          </Row>
          <Row label="API usage today" hint="Live counter of successful API calls per model, summed over all keys. Resets at 00:00 UTC." last>
            <GeminiUsageDisplay keyIds={geminiKeyIds} />
          </Row>
        </div>
      </Section>

      {/* === B · SITES & BLOCKING === */}
      <Section style={{ marginTop: 48 }} num="B" label="Sites & blocking" count={`${SUPPORTED_DOMAINS.length} SITES · ${activeSites} ACTIVE · ${blockedToday} BLOCKED TODAY`}>
        <div className="card-flat" style={{ borderRadius: 0 }}>
          <table className="dtable">
            <thead>
              <tr>
                <th style={{ paddingLeft: 24 }}>Site</th>
                <th style={{ textAlign: 'center' }}>Quizzes</th>
                <th style={{ textAlign: 'center' }}>Reels / Shorts</th>
                <th style={{ textAlign: 'center' }}>Sponsored</th>
                <th style={{ textAlign: 'center' }}>Suggested</th>
                <th style={{ textAlign: 'center', paddingRight: 24 }}>Strangers</th>
              </tr>
            </thead>
            <tbody>
              {SUPPORTED_DOMAINS.map(s => {
                const reelsKey = s.reels as keyof SettingsType;
                const sponsoredKey = s.sponsored as keyof SettingsType | null;
                const suggestedKey = s.suggested as keyof SettingsType | null;
                const strangersKey = s.strangers as keyof SettingsType | null;
                return (
                  <tr key={s.domain}>
                    <td style={{ paddingLeft: 24 }}>
                      <div className="serif" style={{ fontWeight: 600, fontSize: 16 }}>{s.label}</div>
                      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>{s.hides}</div>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <SiteToggle on={isDomainEnabled(s.domain)} onClick={() => toggleDomain(s.domain)} ariaLabel={`Quizzes on ${s.label}`} />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <SiteToggle on={localSettings[reelsKey] as boolean} onClick={() => toggle(reelsKey)} ariaLabel={`Reels on ${s.label}`} />
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {sponsoredKey
                        ? <SiteToggle on={localSettings[sponsoredKey] as boolean} onClick={() => toggle(sponsoredKey)} ariaLabel={`Sponsored on ${s.label}`} />
                        : <SiteToggle on={false} onClick={() => {}} dim />}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      {suggestedKey
                        ? <SiteToggle on={localSettings[suggestedKey] as boolean} onClick={() => toggle(suggestedKey)} ariaLabel={`Suggested on ${s.label}`} />
                        : <SiteToggle on={false} onClick={() => {}} dim />}
                    </td>
                    <td style={{ textAlign: 'center', paddingRight: 24 }}>
                      {strangersKey
                        ? <SiteToggle on={localSettings[strangersKey] as boolean} onClick={() => toggle(strangersKey)} ariaLabel={`Strangers on ${s.label}`} />
                        : <SiteToggle on={false} onClick={() => {}} dim />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
          <Row
            label="Learn ads from Facebook feed data"
            hint={
              <>
                Reads the feed data Facebook already sends to your browser to find which posts are ads, so ads stay hidden when Facebook changes how the label looks. Nothing leaves your browser. Turn off if Facebook acts strangely.
                {networkSignalsAutoSaveStatus === 'saving' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>SAVING…</span></>}
                {networkSignalsAutoSaveStatus === 'saved' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>AUTO-SAVED</span></>}
              </>
            }
            last
          >
            <ToggleControl
              on={localSettings.blockerNetworkSignals}
              onClick={() => toggle('blockerNetworkSignals')}
              ariaLabel="Learn ads from Facebook feed data"
            />
          </Row>
        </div>

        <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
          <Row
            label="Limit News Feed time"
            hint={
              <>
                After this many active minutes on the Facebook home feed, the feed pauses in every tab. You cannot unlock it early; only turning this off ends the pause. Search, groups, profiles, and Messenger stay open.
                {feedLimitAutoSaveStatus === 'saving' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>SAVING…</span></>}
                {feedLimitAutoSaveStatus === 'saved' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>AUTO-SAVED</span></>}
              </>
            }
          >
            <ToggleControl
              on={localSettings.feedLimitEnabled}
              onClick={() => toggle('feedLimitEnabled')}
              ariaLabel="Limit News Feed time"
            />
          </Row>
          <Row label="Feed time" hint="Active minutes on the home feed before it pauses. Time counts only while you scroll or type in a visible tab.">
            <Stepper
              value={localSettings.feedLimitMinutes}
              unit="min"
              min={1}
              max={120}
              step={localSettings.feedLimitMinutes < 10 ? 1 : 5}
              onChange={n => update('feedLimitMinutes', n)}
            />
          </Row>
          <Row label="Pause length" hint="How long the feed stays paused. The time budget starts again from zero after the pause.">
            <Stepper value={localSettings.feedPauseHours} unit="hr" min={1} max={24} onChange={n => update('feedPauseHours', n)} />
          </Row>
          <Row
            label="While paused, show"
            hint="Panel: one notice with a quiz card. Quiz feed: your due cards become posts you scroll through like the News Feed; the post in the middle of the screen is the one you answer."
            last
          >
            <StyledSelect<FeedPauseStyle>
              value={localSettings.feedPauseStyle}
              onChange={v => update('feedPauseStyle', v)}
              options={[
                { value: 'panel', label: 'Panel with one quiz' },
                { value: 'feed', label: 'Quiz feed (scroll posts)' },
              ]}
            />
          </Row>
        </div>

        <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
          <Row
            label="Messenger focus mode"
            hint={
              <>
                Hides the Facebook top bar (Home, Reels, notifications) on{' '}
                <span className="mono" style={{ fontSize: 12 }}>facebook.com/messages</span> so only your chats stay on screen.
                {messengerAutoSaveStatus === 'saving' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>SAVING…</span></>}
                {messengerAutoSaveStatus === 'saved' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>AUTO-SAVED</span></>}
              </>
            }
          >
            <ToggleControl
              on={localSettings.messengerFocusMode}
              onClick={() => toggle('messengerFocusMode')}
              ariaLabel="Messenger focus mode"
            />
          </Row>
          <Row
            label="Hide chat list"
            hint="Folds the chat list away so only the open chat stays. A handle on the chat's left edge (or the Zalo rail's chats button) brings it back."
          >
            <ToggleControl
              on={localSettings.messengerHideChatList}
              onClick={() => toggle('messengerHideChatList')}
              ariaLabel="Hide Messenger chat list"
            />
          </Row>
          <Row
            label="Messenger theme"
            hint={
              <>
                Restyles Messenger chats. Zalo (always light) is ported from{' '}
                <a href="https://github.com/toanbku/fmess" target="_blank" rel="noopener noreferrer">fMess</a> (MIT).
                CLI turns Messenger into a dark, text-only terminal: each chat is a folder you <span className="mono" style={{ fontSize: 12 }}>cd</span> into, with no pictures or icons.
                It also works with the keyboard alone: type to write, Esc for the chat list, j / k to move, Enter to open, / to search, ? for all keys.
              </>
            }
            last
          >
            <StyledSelect<MessengerThemeId>
              value={localSettings.messengerTheme}
              onChange={v => update('messengerTheme', v)}
              options={[
                { value: 'default', label: 'Default (Messenger)' },
                { value: 'zalo', label: 'Zalo' },
                { value: 'cli', label: 'CLI (terminal, text only)' },
              ]}
            />
          </Row>
        </div>

        {/* Ignored URLs -- pages where the blocker should not run at all.
            Defaults ship with facebook.com/messages so Messenger threads
            inside Facebook's own SPA never get caught by the heuristics. */}
        <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
          <Row
            label="Ignored URLs"
            hint={
              <>
                Pages where the blocker is disabled entirely. Add a host
                (<span className="mono" style={{ fontSize: 12 }}>facebook.com</span>),
                a host + path prefix
                (<span className="mono" style={{ fontSize: 12 }}>facebook.com/messages</span>),
                or a regex like
                <span className="mono" style={{ fontSize: 12 }}> /facebook\.com\/(messages|marketplace)/</span>.
                {ignoreUrlAutoSaveStatus === 'saving' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>SAVING…</span></>}
                {ignoreUrlAutoSaveStatus === 'saved' && <> · <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>AUTO-SAVED</span></>}
              </>
            }
            last
          >
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <FieldInput
                value={ignoreUrlInput}
                onChange={v => setIgnoreUrlInput(v)}
                placeholder="facebook.com/messages"
              />
              <button type="button" onClick={addIgnoredUrl} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
                Add
              </button>
            </div>
          </Row>
          {(ignoreUrlError || localSettings.blockerIgnoredUrls.length > 0) && (
            <div style={{ padding: '14px 0' }}>
              {ignoreUrlError && (
                <div className="mono" style={{ fontSize: 11, color: 'var(--rose)', marginBottom: 8 }}>{ignoreUrlError}</div>
              )}
              {localSettings.blockerIgnoredUrls.length > 0 && (
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {localSettings.blockerIgnoredUrls.map(entry => (
                    <li key={entry}>
                      <span className="pill" style={{ paddingRight: 6, gap: 4 }}>
                        {entry}
                        <button
                          type="button"
                          onClick={() => removeIgnoredUrl(entry)}
                          aria-label={`Remove ${entry}`}
                          style={{ background: 'transparent', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
                        >x</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </Section>

      {/* === C · KEYWORD FILTERS === */}
      <Section style={{ marginTop: 48 }}
          num="C"
          label="Keyword filters"
          count={
            keywordAutoSaveStatus === 'saved' ? 'AUTO-SAVED'
            : keywordAutoSaveStatus === 'saving' ? 'SAVING...'
            : `${localSettings.keywordGroups.length} GROUPS · ${localSettings.blockedKeywords.length} KEYWORDS · ${Object.values(localSettings.keywordHits).reduce((a, b) => a + b, 0)} BLOCKED`
          }>
        <div className="card-flat" style={{ padding: '16px 28px' }}>
          <Row label="Hide posts by keyword" hint="Hide any post on Facebook, Instagram, or YouTube whose text contains a matching word or phrase (whole-word, case-insensitive). Per-group toggles let you mute a topic without losing its keywords.">
            <ToggleControl on={localSettings.hideByKeyword} onClick={() => toggle('hideByKeyword')} ariaLabel="Hide posts by keyword" />
          </Row>
          <div style={{ marginTop: 12 }}>
            <div style={{ marginBottom: 8, fontSize: 12, color: 'var(--text-muted, #888)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Quick add a topic group</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
              {KEYWORD_PRESETS.map(preset => {
                const existing = findGroupByLabel(preset.label);
                const isLive = !!existing && existing.enabled;
                return (
                  <button
                    key={preset.label}
                    onClick={() => addPreset(preset.label, preset.keywords)}
                    title={existing
                      ? `Merge new keywords into existing "${preset.label}" group`
                      : `Create a "${preset.label}" group with ${preset.keywords.length} keywords`}
                    style={{
                      padding: '4px 10px',
                      fontSize: 12,
                      borderRadius: 12,
                      border: '1px solid var(--border, #ddd)',
                      background: isLive ? 'var(--accent-soft, #e8f0fe)' : 'var(--bg-secondary, #f5f5f5)',
                      cursor: 'pointer',
                      color: isLive ? 'var(--accent, #1a73e8)' : 'var(--text, #333)',
                    }}
                  >
                    + {preset.label}{existing ? ' (added)' : ''}
                  </button>
                );
              })}
              <button
                onClick={() => addGroup('Untitled')}
                title="Create a custom topic group"
                style={{
                  padding: '4px 10px',
                  fontSize: 12,
                  borderRadius: 12,
                  border: '1px dashed var(--border, #ddd)',
                  background: 'transparent',
                  cursor: 'pointer',
                  color: 'var(--text, #333)',
                }}
              >
                + New group
              </button>
            </div>
            <SettingsKeywordSuggest
              existingKeywords={localSettings.blockedKeywords}
              onAdd={(topic, keywords) => addAiSuggestion(topic, keywords)}
            />
            <SettingsKeywordAutoGroup
              ungroupedKeywords={
                findGroupByLabel('Uncategorized')?.keywords ?? []
              }
              existingLabels={localSettings.keywordGroups
                .map(g => g.label.trim())
                .filter(label => label && label.toLowerCase() !== 'uncategorized')}
              onApply={applyAutoGroup}
            />
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              <input
                type="text"
                value={keywordInput}
                onChange={e => setKeywordInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    addKeyword(keywordInput);
                    setKeywordInput('');
                  }
                }}
                placeholder='Add a keyword to "Uncategorized", press Enter'
                style={{
                  flex: 1,
                  padding: '6px 12px',
                  fontSize: 13,
                  border: '1px solid var(--border, #ddd)',
                  borderRadius: 6,
                  background: 'var(--bg-input, #fff)',
                  color: 'var(--text, #333)',
                }}
              />
              <button
                onClick={() => { addKeyword(keywordInput); setKeywordInput(''); }}
                style={{
                  padding: '6px 14px',
                  fontSize: 13,
                  borderRadius: 6,
                  border: '1px solid var(--border, #ddd)',
                  background: 'var(--bg-secondary, #f5f5f5)',
                  cursor: 'pointer',
                  color: 'var(--text, #333)',
                }}
              >
                Add
              </button>
            </div>
            {localSettings.keywordGroups.length === 0 ? (
              <div style={{ fontSize: 13, color: 'var(--text-muted, #888)', padding: '8px 0' }}>
                No groups yet. Pick a quick-add topic above, add a keyword, or click "+ New group".
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {localSettings.keywordGroups.map(group => (
                  <KeywordGroupCard
                    key={group.id}
                    group={group}
                    keywordHits={localSettings.keywordHits}
                    onRename={label => renameGroup(group.id, label)}
                    onToggle={() => toggleGroup(group.id)}
                    onDelete={() => deleteGroup(group.id)}
                    onAddKeyword={raw => addKeywordToGroup(group.id, raw)}
                    onRemoveKeyword={kw => removeKeywordFromGroup(group.id, kw)}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="card-flat" style={{ padding: '16px 28px', marginTop: 16 }}>
          <Row label="AI content review" hint="A second filter that runs on posts the keyword filter let through. Sends each post text to Gemini and hides it when it matches any enabled category below. Keyword-matched posts are still hidden first with no API call.">
            <ToggleControl
              on={localSettings.aiQualityFilter.enabled}
              onClick={() => update('aiQualityFilter', { ...localSettings.aiQualityFilter, enabled: !localSettings.aiQualityFilter.enabled })}
              ariaLabel="AI content review"
            />
          </Row>
          {localSettings.aiQualityFilter.enabled && (
            <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Row label="Hide AI-generated slop" hint="Machine-generated, low-effort, padded with filler.">
                <ToggleControl
                  on={localSettings.aiQualityFilter.hideAiSlop}
                  onClick={() => update('aiQualityFilter', { ...localSettings.aiQualityFilter, hideAiSlop: !localSettings.aiQualityFilter.hideAiSlop })}
                  ariaLabel="Hide AI slop"
                />
              </Row>
              <Row label="Hide spam" hint="Repetitive, mass-posted, unrelated promotional or noise content.">
                <ToggleControl
                  on={localSettings.aiQualityFilter.hideSpam}
                  onClick={() => update('aiQualityFilter', { ...localSettings.aiQualityFilter, hideSpam: !localSettings.aiQualityFilter.hideSpam })}
                  ariaLabel="Hide spam"
                />
              </Row>
              <Row label="Hide sales / ads" hint="Primary purpose is to sell or promote a product or service.">
                <ToggleControl
                  on={localSettings.aiQualityFilter.hideSalesAds}
                  onClick={() => update('aiQualityFilter', { ...localSettings.aiQualityFilter, hideSalesAds: !localSettings.aiQualityFilter.hideSalesAds })}
                  ariaLabel="Hide sales and ads"
                />
              </Row>
              <Row label="Hide low-quality / clickbait" hint="Poorly written, substanceless, clickbait, rage-bait without value.">
                <ToggleControl
                  on={localSettings.aiQualityFilter.hideLowQuality}
                  onClick={() => update('aiQualityFilter', { ...localSettings.aiQualityFilter, hideLowQuality: !localSettings.aiQualityFilter.hideLowQuality })}
                  ariaLabel="Hide low quality"
                />
              </Row>
              <div style={{ marginTop: 8 }}>
                <div style={{ marginBottom: 6, fontSize: 12, color: 'var(--ink-3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Extra instructions (optional)
                </div>
                <FieldTextarea
                  value={localSettings.aiQualityFilter.extraInstructions}
                  onChange={v => update('aiQualityFilter', { ...localSettings.aiQualityFilter, extraInstructions: v.slice(0, 500) })}
                  placeholder={'e.g. "Hide posts that are just screenshots of tweets" or "Hide political commentary"'}
                  rows={3}
                />
              </div>
              <div
                style={{
                  marginTop: 4,
                  fontSize: 12,
                  color: localSettings.geminiApiKey.trim() ? 'var(--ink-3)' : 'var(--clay-deep, #c0392b)',
                }}
              >
                {localSettings.geminiApiKey.trim()
                  ? 'Uses your Gemini API key from the AI provider section. Each post is reviewed once and cached.'
                  : 'No Gemini API key set. AI review is paused until you add a key under the AI provider section.'}
              </div>
            </div>
          )}
        </div>
      </Section>

      {/* === D · QUIZ BEHAVIOUR === */}
      <Section style={{ marginTop: 48 }} num="D" label="Quiz and speaking" count="14 SETTINGS">
        <div className="card-flat" style={{ padding: '4px 28px 0' }}>
          <Group id="quiz" label="Quiz" first>
          <Row label="Show after N posts" hint="Cards appear once you have scrolled past this many feed items.">
            <Stepper value={localSettings.showAfterNPosts} unit="posts" min={1} max={50} onChange={n => update('showAfterNPosts', n)} />
          </Row>
          <Row label="Pause after a card" hint="Cooldown before another quiz can appear on the same site.">
            <Stepper value={localSettings.pauseMinutesAfterQuiz} unit="min" min={0} max={180} onChange={n => update('pauseMinutesAfterQuiz', n)} />
          </Row>
          <Row label="Allow skip" hint="Show a Skip button and let Esc move past a card without grading.">
            <ToggleControl on={localSettings.allowSkip} onClick={() => toggle('allowSkip')} ariaLabel="Allow skip" />
          </Row>
          <Row label="Auto-speak answer" hint="Pronounce the correct answer aloud when you answer correctly or finish a retry.">
            <ToggleControl on={localSettings.autoSpeakAnswer} onClick={() => toggle('autoSpeakAnswer')} ariaLabel="Auto speak answer" />
          </Row>
          <Row label="Keyboard shortcuts" hint="Number keys to pick MCQ options, Enter to submit, Esc to skip.">
            <ToggleControl on={localSettings.enableKeyboardShortcuts} onClick={() => toggle('enableKeyboardShortcuts')} ariaLabel="Keyboard shortcuts" />
          </Row>
          <Row label="Show keyboard hints" hint="Display a small hint row beneath each quiz card.">
            <ToggleControl on={localSettings.showKeyboardHints} onClick={() => toggle('showKeyboardHints')} ariaLabel="Keyboard hints" />
          </Row>
          </Group>
          <Group id="voice" label="Voice and audio">
          <Row
            label="Kokoro Local engine"
            hint={
              <>
                Expose the in-browser <span className="mono">Kokoro Local</span> engine in the Shadow player. Carries a one-time ~92 MB model download and runs best on WebGPU-capable browsers. Off by default; <span className="mono">Kokoro API</span> and <span className="mono">ElevenLabs API</span> remain available regardless.
              </>
            }
          >
            <ToggleControl
              on={localSettings.enableKokoroLocal}
              onClick={() => toggle('enableKokoroLocal')}
              ariaLabel="Enable Kokoro Local engine"
            />
          </Row>
          <Row
            label="Kokoro API token"
            hint={
              <>
                Hugging Face access token for the Shadow player's <span className="mono">Kokoro TTS - API</span> engine. Free tokens at <span className="mono">huggingface.co/settings/tokens</span> include ~4 GPU-min/day on the Space (cached audio replays for free).
              </>
            }
          >
            <FieldInput
              value={localSettings.kokoroApiToken}
              onChange={v => update('kokoroApiToken', v)}
              mono
              secret
              placeholder="hf_..."
            />
          </Row>
          <Row
            label="ElevenLabs API key"
            hint={
              <>
                API key for the Shadow player's <span className="mono">ElevenLabs - API</span> engine. Free keys at <span className="mono">elevenlabs.io/app/settings/api-keys</span> include ~10k monthly credits on Flash v2.5 (cached audio replays for free). Bypasses the browser-driven path entirely.
              </>
            }
          >
            <FieldInput
              value={localSettings.elevenLabsApiKey}
              onChange={v => update('elevenLabsApiKey', v)}
              mono
              secret
              placeholder="sk_..."
            />
          </Row>
          <Row
            label="Merriam-Webster Learner's API key"
            hint="Free for personal use, 1,000 lookups a day. Register at dictionaryapi.com."
          >
            <FieldInput
              value={localSettings.mwLearnersApiKey}
              onChange={v => update('mwLearnersApiKey', v)}
              mono
              secret
              placeholder="xxxxxxxx-xxxx-..."
            />
          </Row>
          <Row
            label="Word sound sources"
            hint="Order the IPA lab tries recordings. The first one that has the word plays. Untick a source to skip it. The Sound dropdown can still pick any source by hand."
            stacked
          >
            <SourceOrderList
              value={localSettings.pronSourceOrder}
              onChange={v => update('pronSourceOrder', v)}
            />
          </Row>
          </Group>
          <Group id="speaking" label="Speaking check">
          <Row
            label="Check engine"
            hint={ENGINE_HINTS[localSettings.pronCheckEngine]}
          >
            <StyledSelect
              value={localSettings.pronCheckEngine}
              onChange={v => update('pronCheckEngine', v)}
              options={[
                { value: 'local', label: 'On-device (default)' },
                { value: 'browser', label: 'Browser speech' },
                { value: 'gemini', label: 'Gemini audio' },
              ]}
            />
          </Row>
          <Row
            label="On-device model"
            hint="Stored in this browser. The first speaking check downloads it for you."
            stacked
            last
          >
            <LocalScorerControls />
          </Row>
          </Group>
        </div>
      </Section>

      {/* === E · ANSWER MATCHING === */}
      <Section style={{ marginTop: 48 }} num="E" label="Answer matching" count="4 SETTINGS">
        <div className="card-flat" style={{ padding: '4px 28px' }}>
          <Row label="Case sensitive" hint={'"Madrid" vs "madrid" — do they count the same?'}>
            <ToggleControl
              on={!localSettings.lowercaseNormalization}
              onClick={() => toggle('lowercaseNormalization')}
              ariaLabel="Case sensitive"
            />
          </Row>
          <Row label="Ignore characters" hint="Punctuation and accents stripped before comparison.">
            <FieldInput value={localSettings.eliminateChars} onChange={v => update('eliminateChars', v)} mono placeholder=".,!?" />
          </Row>
          <Row label="Fuzzy threshold" hint="Higher means stricter — fewer typos forgiven.">
            <Slider
              label="Levenshtein"
              min={0.6}
              max={1}
              step={0.01}
              value={localSettings.fuzzyThresholds.high}
              onChange={n => setLocalSettings({
                ...localSettings,
                fuzzyThresholds: {
                  ...localSettings.fuzzyThresholds,
                  high: n,
                  medium: Math.min(localSettings.fuzzyThresholds.medium, n),
                },
              })}
            />
          </Row>
          <Row label="Partial credit" hint="Threshold for a Grade-2 partial-credit answer." last>
            <Slider
              label="Partial"
              min={0.5}
              max={localSettings.fuzzyThresholds.high}
              step={0.01}
              value={localSettings.fuzzyThresholds.medium}
              onChange={n => setLocalSettings({
                ...localSettings,
                fuzzyThresholds: { ...localSettings.fuzzyThresholds, medium: n },
              })}
            />
          </Row>
        </div>
      </Section>

      {/* === F · PIPELINE === */}
      <Section style={{ marginTop: 48 }} num="F" label="The pipeline">
        <div className="card-flat" style={{ padding: '24px 32px' }}>
          <pre className="ascii" style={{ margin: 0, fontSize: 12, lineHeight: 1.55 }}>
{`scroll                  scroll
  │                        │
  ▼                        ▼
┌──────┐  every ${showAfter}    ┌──────────┐
│ POST │ ───────────▶│  QUIZ    │
└──────┘  posts      │  (cloze) │
  │                  └────┬─────┘
  ▼                       │
 next                  graded ─▶ SM-2`}
          </pre>
        </div>
      </Section>

      {/* === G · NOTE CAPTURE === */}
      <Section style={{ marginTop: 48 }}
          num="G"
          label="Note capture"
          count={
            noteAutoSaveStatus === 'saved'
              ? 'AUTO-SAVED'
              : noteAutoSaveStatus === 'saving'
                ? 'SAVING…'
                : localSettings.noteCaptureAllSites
                  ? 'ALL SITES'
                  : `${localSettings.noteCaptureAllowlist.length} ALLOWLISTED`
          }>
        <p style={{ fontSize: 13, color: 'var(--ink-3)', margin: '0 0 14px', maxWidth: 720 }}>
          Selections from allowlisted sites become Notes. Auto-saved as you edit.
        </p>
        <div className="card-flat" style={{ padding: '4px 28px' }}>
          <Row
            label="Enable on all sites"
            hint="Capture bookmarks on every site you visit. Overrides the allowlist below."
          >
            <ToggleControl
              on={localSettings.noteCaptureAllSites}
              onClick={() => toggle('noteCaptureAllSites')}
              ariaLabel="Enable note capture on all sites"
            />
          </Row>
          <Row
            label="Capture on local files"
            hint={
              fileAccessAllowed === false
                ? (
                  <>
                    Requires <strong>Allow access to file URLs</strong> for this extension.{' '}
                    <button
                      type="button"
                      onClick={() => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` })}
                      style={{ background: 'none', border: 'none', padding: 0, color: 'var(--clay)', cursor: 'pointer', textDecoration: 'underline', font: 'inherit' }}
                    >
                      Open extension settings
                    </button>
                  </>
                )
                : (
                  <>
                    Pluck text on local <span className="mono" style={{ fontSize: 12 }}>file://</span> pages. Local PDFs open in ScrollLearn's built-in viewer.
                    {fileAccessAllowed === true ? ' File access is on.' : ''}
                  </>
                )
            }
          >
            <ToggleControl
              on={localSettings.noteCaptureLocalFiles}
              onClick={() => toggle('noteCaptureLocalFiles')}
              ariaLabel="Enable note capture on local files"
            />
          </Row>
          <Row
            label="Allowlist domain"
            hint={
              localSettings.noteCaptureAllSites
                ? <>Currently ignored because <strong>Enable on all sites</strong> is on. Turn it off to manage per-host.</>
                : <>Add a host like <span className="mono" style={{ fontSize: 12 }}>en.wikipedia.org</span> or a regex like <span className="mono" style={{ fontSize: 12 }}>/^.*\.wiki/</span>.</>
            }
          >
            <div
              style={{
                display: 'flex',
                gap: 8,
                alignItems: 'center',
                opacity: localSettings.noteCaptureAllSites ? 0.45 : 1,
                pointerEvents: localSettings.noteCaptureAllSites ? 'none' : 'auto',
              }}
              aria-disabled={localSettings.noteCaptureAllSites || undefined}
            >
              <FieldInput
                value={allowlistInput}
                onChange={v => setAllowlistInput(v)}
                placeholder="example.com"
              />
              <button type="button" onClick={addAllowlistDomain} className="btn btn-ghost" style={{ padding: '8px 14px', fontSize: 12 }}>
                Add
              </button>
            </div>
          </Row>
          {(allowlistError || localSettings.noteCaptureAllowlist.length > 0) && (
            <div
              style={{
                padding: '14px 0',
                borderBottom: '1px solid var(--rule)',
                opacity: localSettings.noteCaptureAllSites ? 0.45 : 1,
              }}
            >
              {allowlistError && (
                <div className="mono" style={{ fontSize: 11, color: 'var(--rose)', marginBottom: 8 }}>{allowlistError}</div>
              )}
              {localSettings.noteCaptureAllowlist.length > 0 && (
                <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {localSettings.noteCaptureAllowlist.map(entry => (
                    <li key={entry}>
                      <span className="pill" style={{ paddingRight: 6, gap: 4 }}>
                        {entry}
                        <button
                          type="button"
                          onClick={() => removeAllowlistDomain(entry)}
                          aria-label={`Remove ${entry}`}
                          style={{ background: 'transparent', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
                        >×</button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <Row label="Minimum length" hint="Selections shorter than this are ignored.">
            <Stepper
              value={localSettings.noteMinLength}
              unit="chars"
              min={1}
              max={50}
              onChange={n => update('noteMinLength', n)}
            />
          </Row>
          <Row label="Retention" hint="Notes older than this are deleted automatically. 0 keeps notes forever.">
            <Stepper
              value={localSettings.noteRetentionDays}
              unit="days"
              min={0}
              max={365}
              onChange={n => update('noteRetentionDays', n)}
            />
          </Row>
          <Row label="Translate direction" hint='Used by "Copy EN ↔ VI pairs" and the auto-translate toggle below.'>
            <StyledSelect<TranslateDirection>
              value={localSettings.noteTranslateDirection}
              onChange={v => update('noteTranslateDirection', v)}
              options={[
                { value: 'auto', label: 'Auto-detect' },
                { value: 'en->vi', label: 'EN → VI' },
                { value: 'vi->en', label: 'VI → EN' },
              ]}
            />
          </Row>
          <Row
            label="Auto-translate captures"
            hint="Translate each captured selection in the chosen direction and store it on the note. Off by default."
          >
            <ToggleControl
              on={localSettings.noteAutoTranslate}
              onClick={() => toggle('noteAutoTranslate')}
              ariaLabel="Auto-translate captured notes"
            />
          </Row>
          <Row
            label="Capture toast duration"
            hint="How long the on-page confirmation stays visible after a capture. Click the toast to dismiss it sooner."
            last
          >
            <Stepper
              value={localSettings.noteToastDurationSeconds}
              unit="sec"
              min={1}
              max={30}
              onChange={n => update('noteToastDurationSeconds', n)}
            />
          </Row>
        </div>
      </Section>

      {/* === H · FOCUS CHECK-IN === */}
      <FocusSection
        s={localSettings}
        patch={p => setLocalSettings(prev => ({ ...prev, ...p }))}
        status={focusAutoSaveStatus}
      />

      {/* === I · DATA === */}
      <Section style={{ marginTop: 48, marginBottom: 24 }} num="I" label="Data" count="EXPORT · WIPE">
        <div className="card-flat" style={{ padding: '4px 28px' }}>
          <BackupExportRow />
          <Row label="Clear" hint="Delete every card, deck, note, and setting. This cannot be undone." last>
            <button
              type="button"
              onClick={async () => {
                const ok = await confirm({
                  title: 'Delete all data',
                  message: 'Are you sure you want to delete ALL data? This cannot be undone.',
                  confirmLabel: 'Delete everything',
                  variant: 'danger',
                });
                if (ok) {
                  chrome.storage.local.clear();
                  window.location.reload();
                }
              }}
              className="btn"
              style={{
                background: 'transparent',
                color: 'var(--rose)',
                border: '1px solid var(--rose)',
                padding: '10px 18px',
              }}
            >
              Clear all data
            </button>
          </Row>
        </div>
      </Section>

      {/* === J · ABOUT === */}
      <Section style={{ marginTop: 48, marginBottom: 48 }} num="J" label="About" count={`v${chrome.runtime.getManifest().version}`}>
        <div className="card-flat" style={{ padding: '4px 28px' }}>
          <Row label="Extension" hint="Name and current installed version." last>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
              <span className="serif" style={{ fontSize: 16, fontWeight: 600 }}>
                {chrome.runtime.getManifest().name}
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', letterSpacing: '.05em' }}>
                v{chrome.runtime.getManifest().version}
              </span>
            </div>
          </Row>
        </div>
      </Section>
    </div>
  );
}
