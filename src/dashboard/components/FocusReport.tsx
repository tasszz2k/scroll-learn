import { Fragment, useEffect, useRef, useState } from 'react';
import type { FocusReportRange } from '../../common/types';
import { STORAGE_KEYS } from '../../common/types';
import type { FocusReport as FocusReportData, FocusReportBar } from '../../common/focus/aggregate';
import { dateKeyToMs, localDateKey, nextAnchor, previousAnchor } from '../../common/focus/aggregate';
import { formatMinutes, nextBoundary } from '../../common/focus/checkin';
import { FOCUS_CATEGORIES, FOCUS_CATEGORY_COLORS, FOCUS_CATEGORY_LABELS } from '../../common/focus/labels';
import type { FocusWindowSpan } from '../../common/focus/window';
import { latestWindow, parseWindowHash, shiftWindow } from '../../common/focus/window';
import FocusWindowPanel from './FocusWindowPanel';

// Usage is written about once a minute; reloading faster adds nothing.
const RELOAD_THROTTLE_MS = 15_000;

const RANGES: Array<{ id: FocusReportRange; label: string }> = [
  { id: 'day', label: 'Day' },
  { id: 'week', label: 'Week' },
  { id: 'month', label: 'Month' },
];

function periodTitle(report: FocusReportData): string {
  const start = new Date(dateKeyToMs(report.start));
  const end = new Date(dateKeyToMs(report.end));
  if (report.range === 'day') {
    return start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }
  if (report.range === 'week') {
    const fmt: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
    return `${start.toLocaleDateString(undefined, fmt)} - ${end.toLocaleDateString(undefined, fmt)}`;
  }
  return start.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function barLabel(range: FocusReportRange, key: string): string {
  if (range === 'day') return String(key).padStart(2, '0');
  const d = new Date(dateKeyToMs(key));
  if (range === 'week') return d.toLocaleDateString(undefined, { weekday: 'short' });
  return String(d.getDate());
}

function change(current: number, prior: number, range: FocusReportRange): string {
  const unit = range === 'day' ? 'yesterday' : range === 'week' ? 'last week' : 'last month';
  if (current === 0 && prior === 0) return `same as ${unit}`;
  const diff = current - prior;
  if (Math.abs(diff) < 60_000) return `about the same as ${unit}`;
  const pct = prior > 0 ? ` (${diff > 0 ? '+' : ''}${Math.round((diff / prior) * 100)}%)` : '';
  return `${diff > 0 ? '+' : '-'}${formatMinutes(Math.abs(diff))} vs ${unit}${pct}`;
}

async function fetchReport(
  range: FocusReportRange,
  anchor: string,
): Promise<{ report: FocusReportData | null; error: string | null }> {
  try {
    const res = await chrome.runtime.sendMessage({ type: 'get_focus_report', range, anchor });
    if (res?.ok) return { report: res.data as FocusReportData, error: null };
    return { report: null, error: res?.error ?? 'Could not load the report.' };
  } catch {
    return { report: null, error: 'Could not reach the background worker.' };
  }
}

function barTotal(b: FocusReportBar): number {
  return b.distracting + b.work + b.neutral;
}

// A check-in alarm flushes usage right after the boundary; waiting a few
// seconds lets the new window load with its last minute stored.
const BOUNDARY_SETTLE_MS = 5_000;

interface FocusReportProps {
  intervalMin: number;
  enabled: boolean;
}

export default function FocusReport({ intervalMin, enabled }: FocusReportProps) {
  // A notification click names its window in the hash. The day report below
  // then opens on that window's day, so both views agree. Without one, the
  // check-in panel follows the latest window.
  const [picked, setPicked] = useState(() => parseWindowHash(window.location.hash));
  const [range, setRange] = useState<FocusReportRange>('day');
  const [today] = useState(() => localDateKey(Date.now()));
  const [anchor, setAnchor] = useState(() => (picked ? localDateKey(picked.start) : today));
  const [now, setNow] = useState(() => Date.now());
  const [report, setReport] = useState<FocusReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const lastLoad = useRef(0);

  useEffect(() => {
    function onHash() {
      const next = parseWindowHash(window.location.hash);
      setPicked(next);
      if (next) {
        setRange('day');
        setAnchor(localDateKey(next.start));
      }
    }
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setNow(Date.now()), nextBoundary(now, intervalMin) - now + BOUNDARY_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [now, intervalMin]);

  const latest = latestWindow(now, intervalMin);
  const shown = picked ?? latest;
  const isLatest = shown.end >= latest.end;

  // replaceState, not a hash change: Stats scrolls on hashchange, and stepping
  // through windows must not jump the page.
  function pickWindow(span: FocusWindowSpan | null) {
    window.history.replaceState(null, '', span ? `#stats:focus:${span.start}-${span.end}` : '#stats');
    setPicked(span);
  }

  function nextWindow() {
    const next = shiftWindow(shown, 1);
    pickWindow(next.end >= latest.end ? null : next);
  }

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      lastLoad.current = Date.now();
      void fetchReport(range, anchor).then(r => {
        if (cancelled) return;
        if (r.report) setReport(r.report);
        setError(r.error);
      });
    };
    load();
    function onChanged(changes: { [key: string]: chrome.storage.StorageChange }, area: string) {
      if (area !== 'local') return;
      const watched = (k: string) =>
        k.startsWith(STORAGE_KEYS.FOCUS_DAY_PREFIX) || k.startsWith(STORAGE_KEYS.FOCUS_TITLE_PREFIX) || k === STORAGE_KEYS.FOCUS_DAYS;
      if (!Object.keys(changes).some(watched)) return;
      if (Date.now() - lastLoad.current < RELOAD_THROTTLE_MS) return;
      load();
    }
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      cancelled = true;
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, [range, anchor]);

  const isCurrent = report ? report.end >= today : true;
  const maxBar = report ? Math.max(1, ...report.bars.map(barTotal)) : 1;

  const reportCard = (
    <div className="card-flat" style={{ padding: 24, marginTop: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {RANGES.map(r => (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={range === r.id ? 'btn btn-dark' : 'btn btn-ghost'}
              style={{ padding: '6px 14px', fontSize: 12 }}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setAnchor(a => previousAnchor(range, a))}
            aria-label="Previous period"
          >
            Prev
          </button>
          <span className="mono" style={{ fontSize: 12, minWidth: 150, textAlign: 'center' }}>
            {report ? periodTitle(report) : ''}
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: '6px 10px', fontSize: 12 }}
            onClick={() => setAnchor(a => nextAnchor(range, a))}
            disabled={isCurrent}
            aria-label="Next period"
          >
            Next
          </button>
          {!isCurrent && (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '6px 10px', fontSize: 12 }}
              onClick={() => setAnchor(today)}
            >
              Today
            </button>
          )}
        </div>
      </div>

      {error && <div style={{ marginTop: 16, color: 'var(--rose, #C4736B)', fontSize: 13 }}>{error}</div>}

      {report && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 24, marginTop: 20 }}>
            <div>
              <div className="stat-num">{formatMinutes(report.total.active)}</div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>
                active · {change(report.total.active, report.previous.active, range)}
              </div>
            </div>
            <div>
              <div className="stat-num" style={{ color: FOCUS_CATEGORY_COLORS.distracting }}>
                {formatMinutes(report.total.distracting)}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 4 }}>
                Distracting · {change(report.total.distracting, report.previous.distracting, range)}
              </div>
            </div>
          </div>

          {report.total.active === 0 ? (
            <div style={{ textAlign: 'center', color: 'var(--ink-4)', padding: '32px 0' }}>
              No browsing time in this period.
            </div>
          ) : (
            <>
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 160, marginTop: 24 }}>
                {report.bars.map(b => (
                  <div
                    key={b.key}
                    title={`${barLabel(range, b.key)} · active ${formatMinutes(b.active)} · Distracting ${formatMinutes(b.distracting)} · Work ${formatMinutes(b.work)} · Neutral ${formatMinutes(b.neutral)}`}
                    style={{ flex: 1, display: 'flex', flexDirection: 'column-reverse', height: '100%' }}
                  >
                    {FOCUS_CATEGORIES.map(c => (
                      <div
                        key={c}
                        style={{
                          height: `${(b[c] / maxBar) * 100}%`,
                          background: FOCUS_CATEGORY_COLORS[c],
                        }}
                      />
                    ))}
                  </div>
                ))}
              </div>
              <hr className="rule-thin" style={{ margin: '10px 0' }} />
              <div style={{ display: 'flex', gap: 3 }} className="mono">
                {report.bars.map((b, i) => {
                  const every = range === 'day' ? 6 : range === 'month' ? 7 : 1;
                  return (
                    <span key={b.key} style={{ flex: 1, fontSize: 10, color: 'var(--ink-4)', textAlign: 'center' }}>
                      {i % every === 0 ? barLabel(range, b.key) : ''}
                    </span>
                  );
                })}
              </div>
              <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 12, color: 'var(--ink-2)' }}>
                {FOCUS_CATEGORIES.map(c => (
                  <span key={c}>
                    <span
                      style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: FOCUS_CATEGORY_COLORS[c], marginRight: 6 }}
                    />
                    {FOCUS_CATEGORY_LABELS[c]} <span className="mono">{formatMinutes(report.total[c])}</span>
                  </span>
                ))}
              </div>

              <div className="eyebrow" style={{ marginTop: 24 }}>Top domains</div>
              {report.top.length === 0 && (
                <div style={{ marginTop: 8, fontSize: 13, color: 'var(--ink-4)' }}>No site had 1 minute or more.</div>
              )}
              <table style={{ width: '100%', marginTop: 8, fontSize: 13, borderCollapse: 'collapse' }}>
                <tbody>
                  {report.top.map(t => {
                    const titles = report.titles?.[t.domain] ?? [];
                    const open = expanded === t.domain;
                    return (
                      <Fragment key={t.domain}>
                        <tr style={{ borderTop: '1px solid var(--rule)' }}>
                          <td style={{ padding: '6px 0' }}>
                            {titles.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setExpanded(open ? null : t.domain)}
                                aria-expanded={open}
                                style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit', color: 'inherit', textAlign: 'left' }}
                              >
                                <span className="mono" style={{ color: 'var(--ink-4)', marginRight: 6 }}>{open ? '-' : '+'}</span>
                                {t.domain}
                              </button>
                            ) : (
                              <span style={{ paddingLeft: 16 }}>{t.domain}</span>
                            )}
                          </td>
                          <td className="mono" style={{ textAlign: 'right', padding: '6px 0' }}>{formatMinutes(t.ms)}</td>
                          <td className="mono" style={{ textAlign: 'right', padding: '6px 0', color: 'var(--ink-4)', width: 140 }}>
                            {t.audibleMs > 0 ? `${formatMinutes(t.audibleMs)} audio` : ''}
                          </td>
                        </tr>
                        {open &&
                          titles.map(title => (
                            <tr key={`${t.domain}|${title.title}`}>
                              <td style={{ padding: '3px 0 3px 30px', color: 'var(--ink-2)', fontSize: 12, wordBreak: 'break-word' }}>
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
                    );
                  })}
                </tbody>
              </table>
              <div style={{ marginTop: 8, fontSize: 11, color: 'var(--ink-4)' }}>
                Active is clock time. Category totals add focused and audible time, so they can be higher.
                {report.titleRetentionDays !== undefined &&
                  ` Click a domain to see its page titles. Titles are kept for ${report.titleRetentionDays} days.`}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      {(enabled || picked) && (
        <FocusWindowPanel
          key={`${shown.start}-${shown.end}`}
          start={shown.start}
          end={shown.end}
          isLatest={isLatest}
          onPrev={() => pickWindow(shiftWindow(shown, -1))}
          onNext={nextWindow}
          onLatest={() => pickWindow(null)}
        />
      )}
      {reportCard}
    </>
  );
}
