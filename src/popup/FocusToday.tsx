import { useEffect, useState } from 'react';
import type { FocusCategory, Settings } from '../common/types';
import type { FocusDaySummary } from '../common/focus/aggregate';
import { classify, domainMatches } from '../common/focus/classify';
import { formatMinutes } from '../common/focus/checkin';
import { BROWSER_DOMAIN, LOCAL_FILES_DOMAIN, domainFromUrl } from '../common/focus/domain';
import { FOCUS_CATEGORIES, FOCUS_CATEGORY_COLORS, FOCUS_CATEGORY_LABELS } from '../common/focus/labels';

interface FocusTodayData {
  enabled: boolean;
  summary: FocusDaySummary;
  snoozeUntil: number;
}

const SNOOZE_MINUTES = 30;

async function fetchFocusToday(): Promise<{ tabDomain: string | null; data: FocusTodayData | null }> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const res = await chrome.runtime.sendMessage({ type: 'get_focus_today' });
    return { tabDomain: domainFromUrl(tab?.url), data: res?.ok ? (res.data as FocusTodayData) : null };
  } catch {
    // The worker may be restarting; the section just stays empty.
    return { tabDomain: null, data: null };
  }
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function FocusToday({
  settings,
  onSettings,
}: {
  settings: Settings;
  onSettings: (next: Settings) => void;
}) {
  const [data, setData] = useState<FocusTodayData | null>(null);
  const [tabDomain, setTabDomain] = useState<string | null>(null);
  // The popup lives for seconds, so one timestamp is enough for time rules.
  const [openedAt] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    void fetchFocusToday().then(r => {
      if (cancelled) return;
      setTabDomain(r.tabDomain);
      setData(r.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function markDomain(category: FocusCategory) {
    if (!tabDomain) return;
    // "music.youtube.com" is Distracting through the "youtube.com" entry, so
    // un-marking must move that entry, not the subdomain.
    const listed =
      category === 'neutral'
        ? settings.focusDistractingDomains
            .filter(p => domainMatches(tabDomain, p))
            .sort((a, b) => b.length - a.length)[0]
        : undefined;
    const domain = listed ?? tabDomain;
    const res = await chrome.runtime.sendMessage({ type: 'focus_mark_domain', domain, category });
    if (res?.ok && res.data) onSettings(res.data as Settings);
  }

  async function snooze(minutes: number) {
    const res = await chrome.runtime.sendMessage({ type: 'focus_snooze', minutes });
    if (res?.ok) setData(prev => (prev ? { ...prev, snoozeUntil: Number(res.data) || 0 } : prev));
  }

  function openFocusReport() {
    void chrome.tabs.create({ url: chrome.runtime.getURL('index.html#stats:focus') });
  }

  if (!settings.focusEnabled) return null;

  const total = data?.summary.total;
  const active = total?.active ?? 0;
  const catSum = total ? total.distracting + total.work + total.neutral : 0;
  const tabCategory = tabDomain ? classify(tabDomain, openedAt, settings) : null;
  const canMark = tabDomain !== null && tabDomain !== BROWSER_DOMAIN && tabDomain !== LOCAL_FILES_DOMAIN;

  return (
    <section className="section">
      <div
        className="focus-summary"
        role="link"
        tabIndex={0}
        title="Open the focus report in the dashboard"
        onClick={openFocusReport}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openFocusReport();
          }
        }}
      >
        <div className="section-head">
          <span className="eyebrow">Focus today</span>
          <span className="url">{formatMinutes(active)} active</span>
        </div>

        <div
          style={{ display: 'flex', height: 8, borderRadius: 4, overflow: 'hidden', background: 'var(--rule)', marginBottom: 8 }}
          aria-hidden="true"
        >
          {catSum > 0 &&
            FOCUS_CATEGORIES.map(c => (
              <div key={c} style={{ width: `${((total?.[c] ?? 0) / catSum) * 100}%`, background: FOCUS_CATEGORY_COLORS[c] }} />
            ))}
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: 12, marginBottom: 8 }}>
          {FOCUS_CATEGORIES.map(c => (
            <span key={c}>
              <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: FOCUS_CATEGORY_COLORS[c], marginRight: 4 }} />
              {FOCUS_CATEGORY_LABELS[c]} <span className="mono">{formatMinutes(total?.[c] ?? 0)}</span>
            </span>
          ))}
        </div>

        {data && data.summary.top.length > 0 && (
          <ol style={{ margin: '0 0 8px', padding: 0, listStyle: 'none', fontSize: 12 }}>
            {data.summary.top.map(t => (
              <li key={t.domain} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.domain}</span>
                <span className="mono">{formatMinutes(t.ms)}</span>
              </li>
            ))}
          </ol>
        )}

        {data && data.summary.longestDistractingMs > 0 && (
          <div style={{ fontSize: 12, marginBottom: 8, color: 'var(--ink-3)' }}>
            Longest Distracting session: <span className="mono">{formatMinutes(data.summary.longestDistractingMs)}</span>
          </div>
        )}
      </div>

      {canMark && (
        <div className="site-row">
          <div>
            <div className="head">{tabDomain}</div>
            <div className="sub">Now: {tabCategory ? FOCUS_CATEGORY_LABELS[tabCategory] : 'Neutral'}</div>
          </div>
          {tabCategory === 'distracting' ? (
            <button type="button" className="btn btn-ghost" onClick={() => void markDomain('neutral')}>
              Not distracting
            </button>
          ) : (
            <button type="button" className="btn btn-clay" onClick={() => void markDomain('distracting')}>
              Mark Distracting
            </button>
          )}
        </div>
      )}

      <div className="site-row">
        <div>
          <div className="head">Check-in alerts</div>
          <div className="sub">
            {data && data.snoozeUntil > 0 ? `Snoozed until ${clock(data.snoozeUntil)}` : `Every ${settings.focusIntervalMin} min`}
          </div>
        </div>
        {data && data.snoozeUntil > 0 ? (
          <button type="button" className="btn btn-ghost" onClick={() => void snooze(0)}>
            Resume
          </button>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => void snooze(SNOOZE_MINUTES)}>
            Snooze {SNOOZE_MINUTES} min
          </button>
        )}
      </div>
    </section>
  );
}
