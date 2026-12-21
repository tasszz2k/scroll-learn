import { useEffect, useMemo, useRef, useState } from 'react';
import { getSettings, saveSettings } from '../../../../common/storage';
import { DEFAULT_IPA_PLAN, type IpaPlanPace, type IpaPlanSettings, type IpaProgress } from '../../../../common/types';
import {
  formatDuration,
  formatSpan,
  minutesPerDayToFinishIn,
  normalizePlan,
  PACE_MODELS,
  PLAN_MAX_MINUTES,
  PLAN_MIN_MINUTES,
  planPath,
} from './pathPlan';

const MINUTE_PRESETS = [10, 20, 30, 45, 60];
const GOALS = [
  { label: '2 weeks', days: 14 },
  { label: '1 month', days: 30 },
  { label: '2 months', days: 60 },
  { label: '3 months', days: 90 },
];
const SAVE_DELAY_MS = 500;

const chip = (active: boolean): React.CSSProperties => ({
  fontSize: 12,
  padding: '4px 12px',
  borderRadius: 999,
  cursor: 'pointer',
  border: `1px ${active ? 'solid' : 'dashed'} ${active ? 'var(--clay, #b1502d)' : 'var(--rule)'}`,
  background: active ? 'var(--clay, #b1502d)' : 'transparent',
  color: active ? '#fff' : 'var(--ink-2)',
});

const noteList: React.CSSProperties = { margin: 0, paddingLeft: 18, listStyle: 'disc', display: 'flex', flexDirection: 'column', gap: 4 };

function formatDate(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export default function IpaPlanner({ progress }: { progress: IpaProgress }) {
  const [plan, setPlan] = useState<IpaPlanSettings>(DEFAULT_IPA_PLAN);
  const [open, setOpen] = useState(true);
  // Only a learner edit is saved, so opening the page never writes.
  const dirty = useRef(false);

  useEffect(() => {
    let cancelled = false;
    void getSettings()
      .then((s) => { if (!cancelled) setPlan(normalizePlan(s.ipaPlan)); })
      .catch(() => { /* keep the defaults when settings cannot be read */ });
    return () => { cancelled = true; };
  }, []);

  // Sliders fire many times a second, so write once after the learner stops.
  useEffect(() => {
    if (!dirty.current) return;
    const id = window.setTimeout(() => {
      void saveSettings({ ipaPlan: plan }).catch(() => { /* the next change saves again */ });
    }, SAVE_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [plan]);

  const result = useMemo(() => planPath(progress, plan, new Date()), [progress, plan]);
  const done = result.remainingMinutes === 0;
  const percent = result.totalMinutes > 0
    ? Math.round((1 - result.remainingMinutes / result.totalMinutes) * 100)
    : 100;
  const model = PACE_MODELS[plan.pace];

  function patch(next: Partial<IpaPlanSettings>) {
    dirty.current = true;
    setPlan((prev) => normalizePlan({ ...prev, ...next }));
  }

  return (
    <section
      aria-label="Finish-date planner"
      className="card-flat"
      style={{ padding: 18, background: 'var(--card)', marginBottom: 20 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <div className="eyebrow" style={{ flex: 1 }}>Finish-date planner</div>
        <button
          type="button"
          className="btn btn-ghost"
          style={{ fontSize: 12, padding: '0 8px' }}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Hide' : 'Show'}
        </button>
      </div>

      {!open && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink-2)' }}>
          {done
            ? 'Every sound is mastered.'
            : `Finish by ${formatDate(result.finishDate)} at ${plan.minutesPerDay} min a day.`}
        </p>
      )}

      {open && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(260px, 1fr)', gap: 24, marginTop: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label htmlFor="ipa-plan-minutes" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                <span>Practice time per day</span>
                <span className="mono" style={{ color: 'var(--clay, #b1502d)' }}>{plan.minutesPerDay} min</span>
              </label>
              <input
                id="ipa-plan-minutes"
                type="range"
                min={PLAN_MIN_MINUTES}
                max={PLAN_MAX_MINUTES}
                step={5}
                value={plan.minutesPerDay}
                onChange={(e) => patch({ minutesPerDay: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--clay, #b1502d)' }}
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                {MINUTE_PRESETS.map((m) => (
                  <button key={m} type="button" style={chip(plan.minutesPerDay === m)} aria-pressed={plan.minutesPerDay === m} onClick={() => patch({ minutesPerDay: m })}>
                    {m} min
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="ipa-plan-days" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                <span>Days per week</span>
                <span className="mono" style={{ color: 'var(--clay, #b1502d)' }}>{plan.daysPerWeek}</span>
              </label>
              <input
                id="ipa-plan-days"
                type="range"
                min={1}
                max={7}
                step={1}
                value={plan.daysPerWeek}
                onChange={(e) => patch({ daysPerWeek: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--clay, #b1502d)' }}
              />
            </div>

            <div>
              <div style={{ fontSize: 13, marginBottom: 6 }}>Your pace</div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Your pace">
                {(Object.keys(PACE_MODELS) as IpaPlanPace[]).map((id) => (
                  <button key={id} type="button" style={chip(plan.pace === id)} aria-pressed={plan.pace === id} onClick={() => patch({ pace: id })}>
                    {PACE_MODELS[id].label}
                  </button>
                ))}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 6 }}>{model.hint}</div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={plan.includeSpeaking}
                onChange={(e) => patch({ includeSpeaking: e.target.checked })}
                style={{ accentColor: 'var(--clay, #b1502d)' }}
              />
              Include speaking practice
            </label>

            {!done && (
              <div style={{ paddingTop: 14, borderTop: '1px dashed var(--rule)' }}>
                <div style={{ fontSize: 13, marginBottom: 8 }}>Want it sooner? Pick a goal:</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 8 }}>
                  {GOALS.map((g) => {
                    const needed = Math.max(PLAN_MIN_MINUTES, minutesPerDayToFinishIn(result.remainingMinutes, g.days, plan.daysPerWeek));
                    const possible = needed <= PLAN_MAX_MINUTES;
                    const active = possible && needed === plan.minutesPerDay;
                    return (
                      <button
                        key={g.label}
                        type="button"
                        disabled={!possible}
                        aria-pressed={active}
                        onClick={() => patch({ minutesPerDay: needed })}
                        title={possible ? `Set ${needed} min a day` : 'More than the 2 hour limit'}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'flex-start',
                          gap: 2,
                          padding: '8px 12px',
                          borderRadius: 8,
                          textAlign: 'left',
                          cursor: possible ? 'pointer' : 'not-allowed',
                          opacity: possible ? 1 : 0.5,
                          border: `1px solid ${active ? 'var(--clay, #b1502d)' : 'var(--rule)'}`,
                          background: active ? 'var(--paper-2, #f0eada)' : 'transparent',
                          color: 'var(--ink-2)',
                        }}
                      >
                        <span style={{ fontSize: 12 }}>{g.label}</span>
                        <span className="mono" style={{ fontSize: 15, color: 'var(--clay, #b1502d)' }}>
                          {possible ? `${needed} min/day` : 'too much'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-live="polite">
            <div style={{ padding: 16, border: '1px dashed var(--rule)', borderRadius: 10 }}>
              {done ? (
                <div className="serif" style={{ fontSize: 26 }}>Path complete. Every sound is mastered.</div>
              ) : (
                <>
                  <div className="mono" style={{ fontSize: 11, letterSpacing: '.12em', color: 'var(--ink-4)' }}>YOU FINISH ON</div>
                  <div className="serif" style={{ fontSize: 30, lineHeight: 1.15, margin: '4px 0 6px' }}>
                    {formatDate(result.finishDate)}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ink-2)' }}>
                    In about {formatSpan(result.calendarDays)}. {result.practiceDays} practice {result.practiceDays === 1 ? 'day' : 'days'}, {formatDuration(result.remainingMinutes)} in total.
                  </div>
                </>
              )}
              <div style={{ height: 8, borderRadius: 4, background: 'var(--rule)', marginTop: 14, overflow: 'hidden' }}>
                <div style={{ width: `${percent}%`, height: '100%', background: 'var(--ok, #2e7d32)' }} />
              </div>
              <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 6 }}>
                {result.masteredSounds} of {result.sounds} sounds mastered, {percent}% of the work done
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 13, marginBottom: 8 }}>
                <span>Time left by section</span>
                <span style={{ fontSize: 11, color: 'var(--ink-3)' }}>
                  <span style={{ color: 'var(--ok, #2e7d32)' }}>&#9632;</span> done{' '}
                  <span style={{ color: 'var(--clay, #b1502d)' }}>&#9632;</span> left
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {result.sections.map((s) => {
                  const donePct = s.totalMinutes > 0 ? (1 - s.remainingMinutes / s.totalMinutes) * 100 : 100;
                  return (
                    <div key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(96px, 150px) 1fr 76px', gap: 10, alignItems: 'center', fontSize: 12 }}>
                      <span style={{ color: 'var(--ink-2)', lineHeight: 1.3 }}>{s.label}</span>
                      <div
                        role="img"
                        aria-label={`${s.label}: ${s.masteredSounds} of ${s.sounds} sounds mastered`}
                        style={{ display: 'flex', height: 8, borderRadius: 4, background: 'var(--clay, #b1502d)', overflow: 'hidden' }}
                      >
                        <div style={{ width: `${donePct}%`, background: 'var(--ok, #2e7d32)' }} />
                      </div>
                      <span className="mono" style={{ textAlign: 'right', color: 'var(--ink-3)', whiteSpace: 'nowrap' }}>
                        {s.remainingMinutes === 0 ? 'done' : formatDuration(s.remainingMinutes)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div
          role="note"
          style={{ marginTop: 18, padding: '12px 16px', borderRadius: 8, background: 'var(--paper-2, #f0eada)', fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.6 }}
        >
          <div style={{ marginBottom: 8 }}>
            <strong>Note.</strong> This is an estimate. It is not a measured time.
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '4px 28px' }}>
            <ul style={noteList}>
              <li>A listening answer takes 15 seconds. A speaking try takes 25 seconds.</li>
              <li>A sound is mastered after 10 listening answers at 80% or better. If you use speaking, it also needs 5 tries at 60% or better.</li>
              <li>The tool uses your real progress. A mastered sound adds 0 minutes.</li>
              <li>Hard sounds (/θ ð ɪ ʊ æ ɜː l r ʒ/) get 1.5 times more time.</li>
            </ul>
            <ul style={noteList}>
              <li>Pair drills count as listening practice for both sounds. They add no extra time.</li>
              <li>The finish date assumes that you practice on the first days of each week.</li>
              <li>If the estimate looks too fast or too slow, change your pace.</li>
              <li>Short daily practice works better than one long session. Stay with one sound for 1 to 2 days.</li>
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
