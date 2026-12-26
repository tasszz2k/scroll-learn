import { useEffect, useMemo, useRef, useState } from 'react';
import { ipaLabel } from '../../../../common/pronAudio/ipa';
import { getSettings, saveSettings } from '../../../../common/storage';
import { samePoints, segmentPath, type Point } from './pathGeometry';
import { nodeKey, PATH, PATH_SECTIONS, type PathNode } from './pathOrder';
import { currentNodeKey, nodeLevel, nodeState, soundSummary, type SoundState, type StarLevel } from './pathSummary';
import StarHint from './StarHint';
import PhonemeLab, { type LabTab } from './PhonemeLab';
import { PHONEME_BY_SYMBOL } from './phonemes';
import { getPhonemeVideo } from './phonemeVideos';
import { useIpaProgress } from './useIpaProgress';
import IpaDrill from './IpaDrill';
import IpaPlanner from './IpaPlanner';
import PreloadPanel, { PreloadSoundButton, PreloadSoundStatus } from './PreloadPanel';
import { usePreload } from './usePreload';

const LEVEL_COLORS: Record<StarLevel, { label: string; bg: string; border: string; ink: string }> = {
  0: { label: 'Not started', bg: 'var(--paper-2, #f0eada)', border: 'var(--rule)', ink: 'var(--ink-2)' },
  1: { label: '0-1 stars', bg: '#fdeee6', border: '#d9773f', ink: '#9a4a17' },
  2: { label: '2-3 stars', bg: '#fff6d6', border: '#e0a800', ink: '#8a6500' },
  3: { label: '4 stars', bg: '#e8f5e9', border: '#2e7d32', ink: '#2e7d32' },
  4: { label: '5 stars', bg: '#2e7d32', border: '#1b5e20', ink: '#ffffff' },
};

function LevelLegend() {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 10, marginBottom: 16, fontSize: 11, color: 'var(--ink-3)' }}>
      {Object.entries(LEVEL_COLORS).map(([level, c]) => (
        <span key={level} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: c.bg, border: `2px solid ${c.border}` }} />
          {c.label}
        </span>
      ))}
    </div>
  );
}

// Left offsets (percent) that make the nodes zig-zag down the column.
const OFFSETS = [30, 52, 38, 16, 34, 56];

function Stars({ count }: { count: number }) {
  return (
    <span aria-label={`${count} of 5 stars`} style={{ letterSpacing: 2, fontSize: 12, color: 'var(--warn, #f9a825)' }}>
      {Array.from({ length: 5 }, (_, i) => (i < count ? '\u2605' : '\u2606')).join('')}
    </span>
  );
}

interface NodeButtonProps {
  node: PathNode;
  index: number;
  state: SoundState;
  level: StarLevel;
  stars: number;
  isCurrent: boolean;
  isSelected: boolean;
  onSelect: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
}

function NodeButton({ node, index, state, level, stars, isCurrent, isSelected, onSelect, buttonRef }: NodeButtonProps) {
  const colors = LEVEL_COLORS[level];
  const label = node.kind === 'sound' ? `/${ipaLabel(node.symbol)}/` : `/${ipaLabel(node.a)}/ - /${ipaLabel(node.b)}/`;
  const isPair = node.kind === 'pair';
  return (
    <div style={{ paddingLeft: `${OFFSETS[index % OFFSETS.length]}%`, position: 'relative', zIndex: 1 }}>
      <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
        {isCurrent && (
          <span
            className="mono"
            style={{ fontSize: 10, letterSpacing: '.12em', padding: '2px 8px', borderRadius: 999, background: 'var(--clay, #b1502d)', color: '#fff' }}
          >
            CONTINUE
          </span>
        )}
        {!isPair && state !== 'new' && <Stars count={stars} />}
        <button
          ref={buttonRef}
          type="button"
          onClick={onSelect}
          aria-pressed={isSelected}
          aria-label={node.kind === 'sound' ? `Sound ${label}, ${state}` : `Contrast ${label}, ${state}`}
          className="mono"
          style={{
            minWidth: isPair ? 92 : 56,
            height: isPair ? 40 : 56,
            padding: isPair ? '0 12px' : 0,
            borderRadius: isPair ? 20 : 28,
            fontSize: isPair ? 12 : 16,
            cursor: 'pointer',
            background: colors.bg,
            color: colors.ink,
            border: `2px ${isPair ? 'dashed' : 'solid'} ${isSelected ? 'var(--clay, #b1502d)' : colors.border}`,
            boxShadow: isCurrent ? '0 0 0 4px rgba(177,80,45,.18)' : undefined,
          }}
        >
          {label}
        </button>
      </div>
    </div>
  );
}

export default function IpaPath() {
  const { progress, getDailySeries } = useIpaProgress();
  const preload = usePreload();
  const current = useMemo(() => currentNodeKey(PATH, progress), [progress]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [lab, setLab] = useState<{ symbol: string; tab: LabTab } | null>(null);
  const [tipDismissed, setTipDismissed] = useState(true);
  // The page header is sticky, so the pinned detail card must start below it.
  const [headerH, setHeaderH] = useState(0);
  useEffect(() => {
    const header = document.querySelector('header');
    if (!header) return;
    const measure = () => setHeaderH(header.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(header);
    return () => ro.disconnect();
  }, []);
  const columnRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const [points, setPoints] = useState<Point[]>([]);

  useEffect(() => {
    let cancelled = false;
    void getSettings()
      .then((s) => { if (!cancelled) setTipDismissed(s.ipaPathTipDismissed); })
      .catch(() => { /* hide the tip when settings cannot be read */ });
    return () => { cancelled = true; };
  }, []);

  // Measure node centres relative to the column, then draw the trail behind
  // them. A ResizeObserver covers width changes; a frame after each progress
  // change covers stars and the CONTINUE badge moving nodes down.
  useEffect(() => {
    const column = columnRef.current;
    if (!column) return;
    let frame = 0;
    const measure = () => {
      const box = column.getBoundingClientRect();
      const next: Point[] = [];
      for (const n of PATH) {
        const el = buttonRefs.current.get(nodeKey(n));
        if (!el) continue;
        const r = el.getBoundingClientRect();
        next.push({ x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 });
      }
      setPoints((prev) => (samePoints(prev, next) ? prev : next));
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const ro = new ResizeObserver(schedule);
    ro.observe(column);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [progress, current]);

  const activeKey = selectedKey ?? current ?? nodeKey(PATH[0]);
  const activeNode = PATH.find((n) => nodeKey(n) === activeKey) ?? PATH[0];

  function dismissTip() {
    setTipDismissed(true);
    void saveSettings({ ipaPathTipDismissed: true }).catch(() => { /* tip may return next visit */ });
  }

  const sectionBlocks = PATH_SECTIONS.map((sec) => ({
    sec,
    nodes: PATH.map((n, i) => ({ n, i })).filter(({ n }) => n.section === sec.id),
  }));

  // A segment is "walked" (solid colour) when the node it leaves is mastered.
  const states = PATH.map((n) => nodeState(n, progress));

  const detailSymbol = activeNode.kind === 'sound' ? activeNode.symbol : activeNode.a;
  const detailPhoneme = PHONEME_BY_SYMBOL[detailSymbol];
  const summary = soundSummary(progress[detailSymbol]);
  const series = getDailySeries(detailSymbol, 7);
  const maxDay = Math.max(1, ...series.map((d) => d.count));
  const video = getPhonemeVideo(detailSymbol);

  return (
    <div>
      {!tipDismissed && (
        <div
          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', marginBottom: 14, border: '1px dashed var(--rule)', borderRadius: 8, fontSize: 13, color: 'var(--ink-2)' }}
        >
          <span style={{ flex: 1 }}>Tip: practice one sound for 1 to 2 days to master it faster.</span>
          <button type="button" onClick={dismissTip} className="btn btn-ghost" style={{ padding: '0 8px', fontSize: 12 }} aria-label="Dismiss tip">
            Dismiss
          </button>
        </div>
      )}

      <IpaPlanner progress={progress} />

      <PreloadPanel job={preload} />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1fr) minmax(320px, 1.4fr)', gap: 24, alignItems: 'start' }}>
        <div className="card-flat" style={{ padding: 18, background: 'var(--card)' }}>
          <div className="eyebrow" style={{ textAlign: 'center', marginBottom: 6 }}>IPA path</div>
          <p style={{ fontSize: 12, color: 'var(--ink-3)', textAlign: 'center', margin: '0 0 16px', lineHeight: 1.5 }}>
            Learn one new sound a day and review the earlier ones. Nothing is locked: open any sound.
            Exercises use American English.
          </p>

          <LevelLegend />

          <div ref={columnRef} style={{ position: 'relative' }}>
            <svg
              aria-hidden
              width="100%"
              height="100%"
              style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none', zIndex: 0 }}
            >
              {points.slice(1).map((p, i) => {
                const walked = states[i] === 'mastered';
                return (
                  <path
                    key={i}
                    d={segmentPath(points[i], p)}
                    fill="none"
                    stroke={walked ? 'var(--ok, #2e7d32)' : 'var(--ink-4, #b9b0a0)'}
                    strokeOpacity={walked ? 0.7 : 0.55}
                    strokeWidth={3}
                    strokeDasharray="2 8"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            {sectionBlocks.map(({ sec, nodes }) => (
              <div key={sec.id} style={{ marginBottom: 18 }}>
                <div
                  className="mono"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'inline-block',
                    paddingRight: 8,
                    background: 'var(--card)',
                    fontSize: 11,
                    letterSpacing: '.12em',
                    color: 'var(--ink-4)',
                    marginBottom: 10,
                  }}
                >
                  {sec.label.toUpperCase()}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  {nodes.map(({ n, i }) => {
                    const key = nodeKey(n);
                    const stars = n.kind === 'sound' ? soundSummary(progress[n.symbol]).stars : 0;
                    return (
                      <NodeButton
                        key={key}
                        node={n}
                        index={i}
                        state={states[i]}
                        level={nodeLevel(n, progress)}
                        stars={stars}
                        isCurrent={key === current}
                        isSelected={key === activeKey}
                        onSelect={() => setSelectedKey(key)}
                        buttonRef={(el) => {
                          if (el) buttonRefs.current.set(key, el);
                          else buttonRefs.current.delete(key);
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          className="card-flat"
          style={{
            padding: 20,
            background: 'var(--card)',
            position: 'sticky',
            top: headerH + 12,
            maxHeight: `calc(100vh - ${headerH + 24}px)`,
            overflowY: 'auto',
          }}
        >
          {activeNode.kind === 'pair' ? (
            <div>
              <div className="serif" style={{ fontSize: 34, lineHeight: 1 }}>
                /{ipaLabel(activeNode.a)}/ <span style={{ color: 'var(--ink-4)' }}>vs</span> /{ipaLabel(activeNode.b)}/
              </div>
              <p style={{ fontSize: 13, color: 'var(--ink-2)', margin: '10px 0 14px' }}>
                Train your ear on this contrast. Pick the word you hear.
              </p>
              <IpaDrill focusPhoneme={activeNode.a} />
            </div>
          ) : (
            detailPhoneme && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
                  <div className="serif" style={{ fontSize: 44, lineHeight: 1 }}>/{ipaLabel(detailPhoneme.symbol)}/</div>
                  <Stars count={summary.stars} />
                  <span style={{ flex: 1 }} />
                  <button type="button" onClick={() => setLab({ symbol: detailPhoneme.symbol, tab: 'listen' })} className="btn btn-clay" style={{ fontSize: 13 }}>
                    Practice
                  </button>
                  <PreloadSoundButton job={preload} symbol={detailPhoneme.symbol} />
                </div>
                <PreloadSoundStatus job={preload} symbol={detailPhoneme.symbol} />
                <StarHint entry={progress[detailPhoneme.symbol]} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: 11, padding: '3px 10px', border: '1px dashed var(--rule)', borderRadius: 999 }}>
                    Progress: {summary.progressPct}%
                  </span>
                  <span className="mono" style={{ fontSize: 11, padding: '3px 10px', border: '1px dashed var(--rule)', borderRadius: 999 }}>
                    Accuracy: {summary.accuracyPct === null ? '--' : `${summary.accuracyPct}%`}
                  </span>
                  {detailPhoneme.contrastWith && (
                    <span className="mono" style={{ fontSize: 11, padding: '3px 10px', border: '1px dashed var(--rule)', borderRadius: 999 }}>
                      Often confused with /{ipaLabel(detailPhoneme.contrastWith)}/
                    </span>
                  )}
                </div>

                <div style={{ fontSize: 14, color: 'var(--ink-2)' }}>
                  {detailPhoneme.name}. {detailPhoneme.description}
                </div>

                {(detailPhoneme.howTo ?? []).length > 0 && (
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 6 }}>How to say it</div>
                    <ol style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                      {(detailPhoneme.howTo ?? []).map((step, i) => <li key={i}>{step}</li>)}
                    </ol>
                  </div>
                )}

                {(detailPhoneme.commonMistakes ?? []).length > 0 && (
                  <div>
                    <div className="eyebrow" style={{ marginBottom: 6 }}>Common mistakes</div>
                    <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.6 }}>
                      {(detailPhoneme.commonMistakes ?? []).map((m, i) => <li key={i}>{m}</li>)}
                    </ul>
                  </div>
                )}

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => setLab({ symbol: detailPhoneme.symbol, tab: video ? 'watch' : 'listen' })} className="btn btn-ghost" style={{ fontSize: 12 }}>
                    {video ? 'Watch the mouth' : 'Listen'}
                  </button>
                  <button type="button" onClick={() => setLab({ symbol: detailPhoneme.symbol, tab: 'spelling' })} className="btn btn-ghost" style={{ fontSize: 12 }}>
                    Spelling
                  </button>
                </div>

                <div>
                  <div className="eyebrow" style={{ marginBottom: 6 }}>Practice, last 7 days</div>
                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 70 }}>
                    {series.map((d) => (
                      <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <div
                          title={`${d.date}: ${d.count}`}
                          style={{ width: '100%', height: `${Math.max(2, Math.round((d.count / maxDay) * 52))}px`, background: d.count > 0 ? 'var(--clay, #b1502d)' : 'var(--rule)', borderRadius: 3 }}
                        />
                        <span className="mono" style={{ fontSize: 9, color: 'var(--ink-4)' }}>{d.date.slice(8)}/{d.date.slice(5, 7)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )
          )}
        </div>
      </div>

      {lab && PHONEME_BY_SYMBOL[lab.symbol] && (
        <PhonemeLab phoneme={PHONEME_BY_SYMBOL[lab.symbol]} initialTab={lab.tab} onClose={() => setLab(null)} />
      )}
    </div>
  );
}
