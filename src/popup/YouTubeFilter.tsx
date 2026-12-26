import { useEffect, useState } from 'react';
import type { Message, Response, Settings, YtChannelList, YtChannelRule } from '../common/types';
import { ytChannelMatches, ytRuleLabel } from '../common/youtubeLanguage';
import type { YtFilterState } from '../content/youtubeLanguage';

// The page applies new settings a moment after storage changes, so one read
// right after a click would still show the old numbers.
const REFRESH_DELAYS_MS = [0, 300, 1200];

async function findYouTubeTab(): Promise<number | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id == null || !tab.url) return null;
    return new URL(tab.url).hostname === 'www.youtube.com' ? tab.id : null;
  } catch {
    return null;
  }
}

async function fetchFilterState(tabId: number): Promise<YtFilterState | null> {
  try {
    const res = (await chrome.tabs.sendMessage(tabId, { type: 'get_yt_filter_state' })) as YtFilterState | undefined;
    return typeof res?.hiddenCount === 'number' ? res : null;
  } catch {
    // A tab that was open before the extension loaded has no content script.
    return null;
  }
}

function currentList(settings: Settings, channel: YtChannelRule): YtChannelList {
  const info = { title: '', channelId: channel.id, channelHandle: channel.handle, channelName: channel.name };
  // Allowed first, in the same order as the filter.
  if (settings.ytAllowedChannels.some(rule => ytChannelMatches(rule, info))) return 'allowed';
  if (settings.ytBlockedChannels.some(rule => ytChannelMatches(rule, info))) return 'blocked';
  return 'none';
}

const LIST_TEXT: Record<YtChannelList, string> = {
  blocked: 'Blocked. Its videos are always hidden.',
  allowed: 'Allowed. Its videos are always shown.',
  none: 'Not on a list. The rules decide.',
};

export default function YouTubeFilter({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (next: Settings) => void;
}) {
  const [tabId, setTabId] = useState<number | null>(null);
  const [filterState, setFilterState] = useState<YtFilterState | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void findYouTubeTab().then(id => {
      if (!cancelled) setTabId(id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const rulesKey = JSON.stringify([settings.ytEnglishOnly, settings.ytBlockedChannels, settings.ytAllowedChannels]);
  useEffect(() => {
    if (tabId === null) return;
    let cancelled = false;
    const timers = REFRESH_DELAYS_MS.map(ms =>
      setTimeout(() => {
        void fetchFilterState(tabId).then(next => {
          if (!cancelled) setFilterState(next);
        });
      }, ms),
    );
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [tabId, rulesKey]);

  async function send(message: Message) {
    const res: Response<Settings> | null = await chrome.runtime.sendMessage(message).catch(() => null);
    setFailed(!res?.ok);
    if (res?.ok && res.data) onSettings(res.data);
  }

  if (tabId === null) return null;

  const channel = filterState?.channel ?? null;
  const list = channel ? currentList(settings, channel) : 'none';
  const setList = (next: YtChannelList) => {
    if (channel) void send({ type: 'yt_set_channel_rule', channel, list: next });
  };

  return (
    <section className="section">
      <div className="section-head">
        <span className="eyebrow">YouTube</span>
        {settings.ytEnglishOnly && filterState && (
          <span className="url">{filterState.hiddenCount} hidden on this page</span>
        )}
      </div>
      <div className="site-row">
        <div>
          <div className="head">English only</div>
          <div className="sub">Hide Vietnamese videos in feeds and suggestions.</div>
        </div>
        <button
          type="button"
          className={'switch' + (settings.ytEnglishOnly ? ' on' : '')}
          aria-pressed={settings.ytEnglishOnly}
          aria-label="English only"
          onClick={() => void send({ type: 'set_settings', settings: { ytEnglishOnly: !settings.ytEnglishOnly } })}
        />
      </div>
      {channel && (
        <div className="site-row yt-channel">
          <div className="yt-channel-text">
            <div className="head" title={ytRuleLabel(channel)}>{ytRuleLabel(channel)}</div>
            <div className="sub">{LIST_TEXT[list]}</div>
          </div>
          <div className="yt-channel-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setList(list === 'blocked' ? 'none' : 'blocked')}>
              {list === 'blocked' ? 'Unblock' : 'Block'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setList(list === 'allowed' ? 'none' : 'allowed')}>
              {list === 'allowed' ? 'Undo allow' : 'Allow'}
            </button>
          </div>
        </div>
      )}
      {failed && <div className="sub yt-error" role="alert">Not saved. Try again.</div>}
    </section>
  );
}
