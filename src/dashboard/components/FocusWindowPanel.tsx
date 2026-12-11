import { Fragment, useEffect, useState } from 'react';
import { formatMinutes } from '../../common/focus/checkin';
import { FOCUS_CATEGORIES, FOCUS_CATEGORY_COLORS, FOCUS_CATEGORY_LABELS } from '../../common/focus/labels';
import { MINUTE_MS } from '../../common/focus/tracking';
import type { FocusWindowDetail, FocusWindowMinute } from '../../common/focus/window';

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function heading(start: number, end: number): string {
  const day = new Date(start).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  return `${clock(start)} - ${clock(end)} · ${day}`;
}

function minuteTitle(m: FocusWindowMinute): string {
  if (m.active === 0) return `${clock(m.minute * MINUTE_MS)} · no browsing`;
  const parts = FOCUS_CATEGORIES.filter(c => m[c] > 0).map(c => `${FOCUS_CATEGORY_LABELS[c]} ${formatMinutes(m[c])}`);
  return `${clock(m.minute * MINUTE_MS)} · ${m.top ?? ''} · ${parts.join(' · ')}`;
}

interface Props {
  start: number;
  end: number;
  isLatest: boolean;
  onPrev: () => void;
  onNext: () => void;
  onLatest: () => void;
}

// One check-in window, minute by minute: the latest one by default, or the
// window a notification click named. The parent keys it by window, so a new
// window remounts it with empty state.
export default function FocusWindowPanel({ start, end, isLatest, onPrev, onNext, onLatest }: Props) {
  const [detail, setDetail] = useState<FocusWindowDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    chrome.runtime
      .sendMessage({ type: 'get_focus_window', start, end })
      .then(res => {
        if (cancelled) return;
        if (res?.ok) setDetail(res.data as FocusWindowDetail);
        else setError(res?.error ?? 'Could not load this check-in.');
      })
      .catch(() => {
        if (!cancelled) setError('Could not reach the background worker.');
      });
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  // Category totals add focused and audible time, so one minute can hold
  // more than 60s; the tallest minute sets the scale.
  const maxMinute = detail ? Math.max(MINUTE_MS, ...detail.minutes.map(m => m.distracting + m.work + m.neutral)) : MINUTE_MS;
  const every = detail && detail.minutes.length > 15 ? 10 : 1;

  return (
    <div className="card-flat" style={{ padding: 24, marginTop: 12, borderLeft: '3px solid var(--accent, #C4736B)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="eyebrow">{isLatest ? 'Last check-in' : 'Check-in window'}</div>
          <div className="mono" style={{ fontSize: 14, marginTop: 4 }}>{heading(start, end)}</div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={onPrev}
            aria-label="Previous check-in"
          >
            Prev
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={onNext}
            disabled={isLatest}
            aria-label="Next check-in"
          >
            Next
          </button>
          {!isLatest && (
            <button type="button" className="btn btn-ghost" style={{ padding: '6px 10px', fontSize: 12 }} onClick={onLatest}>
              Latest
            </button>
          )}
        </div>
      </div>

      {error && <div style={{ marginTop: 16, color: 'var(--rose, #C4736B)', fontSize: 13 }}>{error}</div>}

      {detail && !detail.available && (
        <div style={{ marginTop: 16, color: 'var(--ink-3)', fontSize: 13 }}>
          Minute detail is kept for today and yesterday only. This check-in is older, so only the day report below has its
          time.
        </div>
      )}

      {detail && detail.available && detail.total.active === 0 && (
        <div style={{ textAlign: 'center', color: 'var(--ink-4)', padding: '24px 0' }}>No browsing time in this window.</div>
      )}

      {detail && detail.available && detail.total.active > 0 && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginTop: 20 }}>
            <div>
              <div className="stat-num">{formatMinutes(detail.total.active)}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>active</div>
            </div>
            {FOCUS_CATEGORIES.map(c => (
              <div key={c}>
                <div className="stat-num" style={{ color: FOCUS_CATEGORY_COLORS[c] }}>{formatMinutes(detail.total[c])}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>{FOCUS_CATEGORY_LABELS[c]}</div>
              </div>
            ))}
          </div>

          <div className="eyebrow" style={{ marginTop: 24 }}>Minute by minute</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 80, marginTop: 8 }}>
            {detail.minutes.map(m => (
              <div
                key={m.minute}
                title={minuteTitle(m)}
                style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', height: '100%', background: 'var(--rule)' }}
              >
                {FOCUS_CATEGORIES.map(c => (
                  <div key={c} style={{ height: `${(m[c] / maxMinute) * 100}%`, background: FOCUS_CATEGORY_COLORS[c] }} />
                ))}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 3, marginTop: 4 }} className="mono">
            {detail.minutes.map((m, i) => (
              <span key={m.minute} style={{ flex: 1, fontSize: 10, color: 'var(--ink-4)', textAlign: 'center', overflow: 'hidden' }}>
                {i % every === 0 ? clock(m.minute * MINUTE_MS) : ''}
              </span>
            ))}
          </div>
          {detail.minutes.length <= 15 && (
            <div style={{ display: 'flex', gap: 3, marginTop: 2 }}>
              {detail.minutes.map(m => (
                <span
                  key={m.minute}
                  style={{ flex: 1, fontSize: 10, color: 'var(--ink-3)', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {m.top ?? '-'}
                </span>
              ))}
            </div>
          )}

          <div className="eyebrow" style={{ marginTop: 24 }}>Where the time went</div>
          {detail.top.length === 0 && (
            <div style={{ marginTop: 8, fontSize: 13, color: 'var(--ink-4)' }}>No site had 1 minute or more.</div>
          )}
          <table style={{ width: '100%', marginTop: 8, fontSize: 13, borderCollapse: 'collapse' }}>
            <tbody>
              {detail.top.map(t => (
                <Fragment key={t.domain}>
                  <tr style={{ borderTop: '1px solid var(--rule)' }}>
                    <td style={{ padding: '6px 0' }}>{t.domain}</td>
                    <td className="mono" style={{ textAlign: 'right', padding: '6px 0' }}>{formatMinutes(t.ms)}</td>
                    <td className="mono" style={{ textAlign: 'right', padding: '6px 0', color: 'var(--ink-4)', width: 140 }}>
                      {t.audibleMs > 0 ? `${formatMinutes(t.audibleMs)} audio` : ''}
                    </td>
                  </tr>
                  {(detail.titles[t.domain] ?? []).map(title => (
                    <tr key={`${t.domain}|${title.title}`}>
                      <td style={{ padding: '3px 0 3px 18px', color: 'var(--ink-2)', fontSize: 12, wordBreak: 'break-word' }}>
                        {title.title}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', padding: '3px 0', fontSize: 12, color: 'var(--ink-3)' }}>
                        {formatMinutes(title.ms)}
                      </td>
                      <td className="mono" style={{ textAlign: 'right', padding: '3px 0', fontSize: 12, color: 'var(--ink-4)' }}>
                        {title.audibleMs > 0 ? `${formatMinutes(title.audibleMs)} audio` : ''}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
          <div style={{ marginTop: 8, fontSize: 11, color: 'var(--ink-4)' }}>
            Hover a minute to see its top domain. Category totals add focused and audible time, so they can be higher than
            active time.
          </div>
        </>
      )}
    </div>
  );
}
