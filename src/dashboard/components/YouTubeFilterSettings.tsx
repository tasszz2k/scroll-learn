import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  Message,
  Response,
  Settings as SettingsType,
  YtChannelList,
  YtChannelRule,
} from '../../common/types';
import {
  DEFAULT_YT_CHANNEL_PATTERN,
  DEFAULT_YT_KEYWORDS,
  DEFAULT_YT_TITLE_PATTERN,
} from '../../common/types';
import {
  compileYtMatcher,
  isValidYtPattern,
  parseYtChannelInput,
  ytRuleLabel,
  type YtDecision,
} from '../../common/youtubeLanguage';
import { FieldInput, Row, ToggleControl } from './settingsControls';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

const PATTERN_SAVE_DELAY_MS = 400;

const smallBtn: React.CSSProperties = { padding: '8px 14px', fontSize: 12 };
const errorStyle: React.CSSProperties = { fontSize: 11, color: 'var(--rose)' };
const columnStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10, width: '100%' };
const lineStyle: React.CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' };

function explain({ hide, reason, match }: YtDecision): string {
  const found = match ? `"${match}"` : 'a match';
  const verdict = hide ? 'Hidden.' : 'Shown.';
  switch (reason) {
    case 'allowed-channel':
      return `${verdict} The channel ${found} is on your allowed list.`;
    case 'blocked-channel':
      return `${verdict} The channel ${found} is on your blocked list.`;
    case 'title-pattern':
      return `${verdict} The title regex found ${found} in the title.`;
    case 'channel-pattern':
      return `${verdict} The channel regex found ${found} in the channel name.`;
    case 'keyword':
      return `${verdict} The title has the keyword ${found}.`;
    case 'none':
      return `${verdict} No rule matches this video.`;
  }
}

function Pills({ items, onRemove }: { items: { key: string; label: string; title?: string }[]; onRemove: (index: number) => void }) {
  return (
    <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {items.length === 0 && <li style={{ fontSize: 12, color: 'var(--ink-4)' }}>None</li>}
      {items.map((item, i) => (
        <li key={item.key}>
          <span className="pill" title={item.title} style={{ paddingRight: 6, gap: 4, textTransform: 'none' }}>
            {item.label}
            <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={`Remove ${item.label}`}
              style={{ background: 'transparent', border: 'none', color: 'var(--ink-3)', cursor: 'pointer', padding: 0, fontSize: 14, lineHeight: 1 }}
            >x</button>
          </span>
        </li>
      ))}
    </ul>
  );
}

// The typed text stays in this component until it is a usable regex, so no
// save path can ever see an invalid one.
function PatternField({ label, stored, fallback, onSave }: {
  label: string;
  stored: string;
  fallback: string;
  onSave: (pattern: string) => Promise<boolean>;
}) {
  // Null means "not edited": the field then follows the stored value.
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !isValidYtPattern(draft);

  // The parent renders again on every settings write (for example a keyword
  // hit). A ref keeps those renders from restarting the save timer.
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  useEffect(() => {
    if (draft === null || invalid) return;
    const timer = setTimeout(async () => {
      const ok = await onSaveRef.current(draft);
      // Keep newer text that was typed while the save was running.
      if (ok) setDraft(current => (current === draft ? null : current));
    }, PATTERN_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, invalid]);

  return (
    <div style={columnStyle}>
      <div style={lineStyle}>
        <FieldInput
          value={draft ?? stored}
          onChange={text => setDraft(text === stored ? null : text)}
          ariaLabel={label}
          mono
          alignLeft
          wide
        />
        <button
          type="button"
          className="btn btn-ghost"
          style={smallBtn}
          disabled={draft === null && stored === fallback}
          onClick={() => {
            setDraft(null);
            if (stored !== fallback) void onSave(fallback);
          }}
        >
          Reset
        </button>
      </div>
      {invalid && (
        <div className="mono" role="alert" style={errorStyle}>
          Not saved. This regex has an error, is empty, or matches every text. The last valid regex stays active.
        </div>
      )}
    </div>
  );
}

function ChannelListField({ label, rules, onAdd, onRemove }: {
  label: string;
  rules: YtChannelRule[];
  onAdd: (channel: YtChannelRule) => Promise<boolean>;
  onRemove: (channel: YtChannelRule) => void;
}) {
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim()) return;
    const channel = parseYtChannelInput(input);
    if (!channel) {
      setError('Enter a link such as youtube.com/@name, a @handle, a UC... ID or the exact channel name.');
      return;
    }
    setError(null);
    if (await onAdd(channel)) setInput('');
  }

  return (
    <div style={columnStyle}>
      <form onSubmit={e => void submit(e)} style={lineStyle}>
        <FieldInput value={input} onChange={setInput} placeholder="@handle, link, ID or name" ariaLabel={label} alignLeft wide />
        <button type="submit" className="btn btn-ghost" style={smallBtn}>Add</button>
      </form>
      {error && <div className="mono" role="alert" style={errorStyle}>{error}</div>}
      <Pills
        items={rules.map(rule => ({
          key: JSON.stringify(rule),
          label: ytRuleLabel(rule),
          title: [rule.name, rule.handle, rule.id].filter(Boolean).join(' / '),
        }))}
        onRemove={i => onRemove(rules[i])}
      />
    </div>
  );
}

function TestBox({ settings }: { settings: SettingsType }) {
  const [title, setTitle] = useState('');
  const [channel, setChannel] = useState('');
  const matcher = useMemo(() => compileYtMatcher(settings), [settings]);

  const rule = parseYtChannelInput(channel);
  const decision = title.trim() || channel.trim()
    ? matcher.decide({
        title,
        channelName: rule ? rule.name : channel,
        channelId: rule?.id,
        channelHandle: rule?.handle,
      })
    : null;

  return (
    <div style={columnStyle}>
      <div style={lineStyle}>
        <FieldInput value={title} onChange={setTitle} placeholder="Sample title" ariaLabel="Sample title" alignLeft wide />
        <FieldInput value={channel} onChange={setChannel} placeholder="Sample channel (optional)" ariaLabel="Sample channel" alignLeft />
      </div>
      <div role="status" style={{ fontSize: 13, color: 'var(--ink-2)' }}>
        {decision && explain(decision)}
        {decision?.hide && !settings.ytEnglishOnly && ' The filter is off now, so nothing is hidden yet.'}
      </div>
    </div>
  );
}

// Reads and writes the stored settings directly and keeps no copy of them.
// The popup, the player cover and the Block channel button change the same
// values while this page is open, and a copy could write old ones back.
export default function YouTubeFilterSettings({ settings, onSave }: {
  settings: SettingsType;
  onSave: (settings: Partial<SettingsType>) => Promise<Response<SettingsType>>;
}) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [keywordInput, setKeywordInput] = useState('');
  const keywords = settings.ytVietnameseKeywords;

  async function track(request: () => Promise<Response<SettingsType>>): Promise<boolean> {
    setStatus('saving');
    const ok = await request().then(res => res?.ok === true, () => false);
    setStatus(ok ? 'saved' : 'failed');
    if (ok) setTimeout(() => setStatus(current => (current === 'saved' ? 'idle' : current)), 1500);
    return ok;
  }

  const save = (patch: Partial<SettingsType>) => track(() => onSave(patch));

  const setChannel = (channel: YtChannelRule, list: YtChannelList) =>
    track(async () => {
      const message: Message = { type: 'yt_set_channel_rule', channel, list };
      return chrome.runtime.sendMessage(message);
    });

  async function addKeyword(e: FormEvent) {
    e.preventDefault();
    const keyword = keywordInput.normalize('NFC').trim().replace(/\s+/g, ' ');
    if (!keyword) return;
    const known = keywords.some(k => k.toLowerCase() === keyword.toLowerCase());
    if (known || (await save({ ytVietnameseKeywords: [...keywords, keyword] }))) setKeywordInput('');
  }

  const statusText = { idle: null, saving: 'SAVING...', saved: 'AUTO-SAVED', failed: 'NOT SAVED. TRY AGAIN.' }[status];

  return (
    <div className="card-flat" style={{ padding: '4px 28px', marginTop: 16 }}>
      <Row
        label="English-only YouTube"
        hint={
          <>
            Hides Vietnamese videos in feeds, search, Shorts and suggestions on www.youtube.com. It reads only the title and the channel name.
            Some Vietnamese videos have a translated English title. They stay visible until you block the channel.
            Channel pages, playlists and history are not filtered.
            {statusText && (
              <> · <span className="mono" style={{ fontSize: 11, color: status === 'failed' ? 'var(--rose)' : 'var(--ink-4)' }}>{statusText}</span></>
            )}
          </>
        }
      >
        <ToggleControl
          on={settings.ytEnglishOnly}
          onClick={() => void save({ ytEnglishOnly: !settings.ytEnglishOnly })}
          ariaLabel="English-only YouTube"
        />
      </Row>
      <Row
        label="Cover Vietnamese videos"
        hint="When a Vietnamese video opens, it is paused behind a cover. You can go back, watch it once, or allow the channel."
      >
        <ToggleControl
          on={settings.ytWatchCover}
          onClick={() => void save({ ytWatchCover: !settings.ytWatchCover })}
          ariaLabel="Cover Vietnamese videos"
        />
      </Row>
      <Row
        label="Blocked channels"
        hint="Videos from these channels are always hidden. You can also point at a video on YouTube and click Block channel."
        stacked
      >
        <ChannelListField
          label="Add a blocked channel"
          rules={settings.ytBlockedChannels}
          onAdd={channel => setChannel(channel, 'blocked')}
          onRemove={channel => void setChannel(channel, 'none')}
        />
      </Row>
      <Row
        label="Allowed channels"
        hint="Videos from these channels are always shown, also when a rule below matches. A channel can be on one list only."
        stacked
      >
        <ChannelListField
          label="Add an allowed channel"
          rules={settings.ytAllowedChannels}
          onAdd={channel => setChannel(channel, 'allowed')}
          onRemove={channel => void setChannel(channel, 'none')}
        />
      </Row>
      <Row
        label="Title regex"
        hint="A video is hidden when its title matches. The default finds letters that only Vietnamese uses. Upper and lower case are the same."
        stacked
      >
        <PatternField
          label="Title regex"
          stored={settings.ytTitlePattern}
          fallback={DEFAULT_YT_TITLE_PATTERN}
          onSave={ytTitlePattern => save({ ytTitlePattern })}
        />
      </Row>
      <Row
        label="Channel regex"
        hint="A video is hidden when its channel name matches. The default also finds letters that French and Portuguese use. If it hides a good channel, add the channel to the allowed list."
        stacked
      >
        <PatternField
          label="Channel regex"
          stored={settings.ytChannelPattern}
          fallback={DEFAULT_YT_CHANNEL_PATTERN}
          onSave={ytChannelPattern => save({ ytChannelPattern })}
        />
      </Row>
      <Row
        label="Keywords"
        hint="A video is hidden when its title has one of these words or phrases. Use them for Vietnamese titles without accents. Only whole words match."
        stacked
      >
        <div style={columnStyle}>
          <form onSubmit={e => void addKeyword(e)} style={lineStyle}>
            <FieldInput value={keywordInput} onChange={setKeywordInput} placeholder="phim hay" ariaLabel="Add a keyword" alignLeft />
            <button type="submit" className="btn btn-ghost" style={smallBtn}>Add</button>
            <button
              type="button"
              className="btn btn-ghost"
              style={smallBtn}
              disabled={JSON.stringify(keywords) === JSON.stringify(DEFAULT_YT_KEYWORDS)}
              onClick={() => void save({ ytVietnameseKeywords: [...DEFAULT_YT_KEYWORDS] })}
            >
              Reset
            </button>
          </form>
          <Pills
            items={keywords.map(k => ({ key: k, label: k }))}
            onRemove={i => void save({ ytVietnameseKeywords: keywords.filter((_, j) => j !== i) })}
          />
        </div>
      </Row>
      <Row label="Test a video" hint="Type a title and a channel to see if the filter hides the video, and why." stacked>
        <TestBox settings={settings} />
      </Row>
      <Row label="Debug log" hint="Writes each decision and the speed counters to the browser console on YouTube." last>
        <ToggleControl
          on={settings.ytFilterDebug}
          onClick={() => void save({ ytFilterDebug: !settings.ytFilterDebug })}
          ariaLabel="YouTube filter debug log"
        />
      </Row>
    </div>
  );
}
