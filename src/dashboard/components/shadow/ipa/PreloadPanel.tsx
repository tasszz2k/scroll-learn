import { useEffect, useMemo, useState } from 'react';
import { SOURCE_LABELS, type AudioSourceId } from '../../../../common/pronAudio/sources';
import { getSettings } from '../../../../common/storage';
import { useConfirm } from '../../../hooks/useConfirm';
import Select, { type SelectOption } from '../../Select';
import { PHONEMES } from './phonemes';
import {
  buildPreloadItems,
  countSentenceChars,
  type PreloadOptions,
  type PreloadSentenceEngine,
} from './preloadPlan';
import type { PreloadProgress } from './preloadRunner';
import { useCachedCounts } from './useCachedCounts';
import { useSoundPreloaded, type PreloadJob } from './usePreload';

// Flash v2.5 bills about half a credit per character.
const ELEVEN_CREDITS_PER_CHAR = 0.5;

const WORD_SOURCE_IDS: AudioSourceId[] = ['cambridge', 'mw', 'oxford', 'google-us', 'opendict'];

const ENGINE_LABEL: Record<PreloadSentenceEngine, string> = {
  'elevenlabs-api': 'ElevenLabs',
  'kokoro-api': 'Kokoro (API)',
  'kokoro-local': 'Kokoro (in browser)',
};

const STATE_TEXT: Record<PreloadProgress['state'], string> = {
  idle: '',
  running: 'Loading',
  done: 'Done',
  cancelled: 'Cancelled',
  paused: 'Stopped',
};

export function PreloadStatus({ progress }: { progress: PreloadProgress }) {
  if (progress.state === 'idle' && !progress.message) return null;
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} role="status" aria-live="polite">
      {progress.total > 0 && (
        <div style={{ height: 6, background: 'var(--rule)', borderRadius: 3, overflow: 'hidden' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--clay, #b1502d)', transition: 'width 150ms ease' }} />
        </div>
      )}
      <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.5 }}>
        {STATE_TEXT[progress.state] && <strong>{STATE_TEXT[progress.state]} </strong>}
        {progress.label}
        {progress.total > 0 && ` · ${progress.done}/${progress.total}`}
        {progress.alreadyCached > 0 && ` · ${progress.alreadyCached} already cached`}
        {progress.downloaded > 0 && ` · ${progress.downloaded} new`}
        {progress.failed > 0 && ` · ${progress.failed} failed`}
        {progress.state === 'running' && progress.current && ` · now: ${progress.current}`}
      </div>
      {progress.message && (
        <div style={{ fontSize: 12, color: progress.state === 'running' ? 'var(--ink-3)' : 'var(--err, #c62828)' }}>
          {progress.message}
        </div>
      )}
      {progress.failures.length > 0 && progress.state !== 'running' && (
        <details style={{ fontSize: 12, color: 'var(--ink-3)' }}>
          <summary style={{ cursor: 'pointer' }}>{progress.failures.length} item{progress.failures.length === 1 ? '' : 's'} not loaded</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18, maxHeight: 140, overflowY: 'auto' }}>
            {progress.failures.map((f, i) => (
              <li key={i}>
                <span className="mono">{f.text}</span>: {f.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

// Button for one sound, shown next to Practice. Uses the options set in the
// preload panel.
export function PreloadSoundButton({ job, symbol }: { job: PreloadJob; symbol: string }) {
  const mine = job.scope === symbol;
  const loaded = useSoundPreloaded(symbol, job.options, job.progress.state);
  if (loaded && !(job.running && mine)) {
    return (
      <span
        className="mono"
        style={{ fontSize: 12, padding: '6px 14px', color: 'var(--ok, #2e7d32)', border: '1px solid var(--ok, #2e7d32)', borderRadius: 999, background: 'rgba(46, 125, 50, 0.08)' }}
        title="All words and sentences of this sound are cached. They play at once."
      >
        {'\u2713'} Audio loaded
      </span>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-ghost"
      style={{ fontSize: 13 }}
      disabled={job.running}
      onClick={() => void job.start(symbol)}
      title="Download and cache the words and sentences of this sound so they play at once. Uses the sources set in Preload audio."
    >
      {job.running && mine ? 'Loading...' : 'Preload audio'}
    </button>
  );
}

// Progress for the sound's own job. Shown under the header row.
export function PreloadSoundStatus({ job, symbol }: { job: PreloadJob; symbol: string }) {
  if (job.scope !== symbol) return null;
  return <PreloadStatus progress={job.progress} />;
}

export default function PreloadPanel({ job }: { job: PreloadJob }) {
  const confirm = useConfirm();
  const { options, setOptions, progress, running } = job;
  const [hasMwKey, setHasMwKey] = useState(false);
  const [kokoroLocalOn, setKokoroLocalOn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getSettings()
      .then((s) => {
        if (cancelled) return;
        setHasMwKey(Boolean((s.mwLearnersApiKey ?? '').trim()));
        setKokoroLocalOn(Boolean(s.enableKokoroLocal));
      })
      .catch(() => { /* leave the options off */ });
    return () => { cancelled = true; };
  }, []);

  const cached = useCachedCounts(progress);
  const totalWords = useMemo(() => buildPreloadItems(PHONEMES, { words: true, sentences: false }).length, []);

  const set = (patch: Partial<PreloadOptions>) => setOptions({ ...options, ...patch });

  const all = useMemo(() => buildPreloadItems(PHONEMES, options), [options]);
  const wordCount = all.filter((i) => i.kind === 'word').length;
  const sentenceCount = all.length - wordCount;
  const chars = countSentenceChars(all);

  const wordOptions: SelectOption<PreloadOptions['wordSource']>[] = [
    { value: 'auto', label: 'Auto (your source order)', hint: 'Same order the word player uses' },
    ...WORD_SOURCE_IDS.map((id) => ({
      value: id,
      label: SOURCE_LABELS[id],
      disabled: id === 'mw' && !hasMwKey,
      hint: id === 'mw' && !hasMwKey
        ? 'Add a Learner\'s API key in Settings'
        : `${cached.words[id] ?? 0} of ${totalWords} cached`,
    })),
  ];
  const engineOptions: SelectOption<PreloadSentenceEngine>[] = [
    { value: 'elevenlabs-api', label: ENGINE_LABEL['elevenlabs-api'], hint: 'Needs an API key. Spends credits once per sentence.' },
    { value: 'kokoro-api', label: ENGINE_LABEL['kokoro-api'], hint: 'Needs a Hugging Face token. Free.' },
    ...(kokoroLocalOn
      ? [{ value: 'kokoro-local' as const, label: ENGINE_LABEL['kokoro-local'], hint: 'Runs on this computer. Free.' }]
      : []),
  ];

  async function loadAll() {
    if (options.words && options.wordSource === 'cambridge') {
      const ok = await confirm({
        title: 'Load Cambridge words',
        message: `This opens up to ${wordCount} Cambridge word pages in a background tab, one every few seconds. It can take two hours or more. Their terms do not allow bulk download, and they can block your browser. Keep the sounds for your own study only.`,
        confirmLabel: 'Load',
      });
      if (!ok) return;
    }
    if (options.sentences && options.sentenceEngine === 'elevenlabs-api') {
      const credits = Math.round(chars * ELEVEN_CREDITS_PER_CHAR);
      const ok = await confirm({
        title: 'Load all sounds',
        message: `This renders up to ${sentenceCount} sentences (${chars} characters) with ElevenLabs, about ${credits} credits. Sentences already cached are skipped and replays are free. Words are fetched from the word source.`,
        confirmLabel: 'Load',
      });
      if (!ok) return;
    }
    void job.start(null);
  }

  return (
    <details
      open={running || undefined}
      className="card-flat"
      style={{ padding: '10px 14px', marginBottom: 14, background: 'var(--card)', border: '1px solid var(--rule)', borderRadius: 8 }}
    >
      <summary style={{ cursor: 'pointer', fontSize: 13, color: 'var(--ink-2)' }}>
        Preload audio <span style={{ color: 'var(--ink-4)' }}>(so words and sentences play at once)</span>
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, minWidth: 90 }}>
            <input type="checkbox" checked={options.words} disabled={running} onChange={(e) => set({ words: e.target.checked })} />
            Words
          </label>
          <Select
            value={options.wordSource}
            options={wordOptions}
            onChange={(v) => set({ wordSource: v })}
            disabled={running || !options.words}
            width={230}
            menuWidth={300}
            ariaLabel="Word audio source"
          />
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{wordCount} words in all sounds</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, minWidth: 90 }}>
            <input type="checkbox" checked={options.sentences} disabled={running} onChange={(e) => set({ sentences: e.target.checked })} />
            Sentences
          </label>
          <Select
            value={options.sentenceEngine}
            options={engineOptions}
            onChange={(v) => set({ sentenceEngine: v })}
            disabled={running || !options.sentences}
            width={230}
            menuWidth={320}
            ariaLabel="Sentence voice engine"
          />
          <span className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>{sentenceCount} sentences, {chars} characters</span>
        </div>
        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-3)', lineHeight: 1.7 }}>
          <div>Cached words: {WORD_SOURCE_IDS.map((id) => `${SOURCE_LABELS[id]} ${cached.words[id] ?? 0}`).join(' \u00b7 ')}</div>
          <div>Cached sentences: {engineOptions.map((o) => `${ENGINE_LABEL[o.value]} ${cached.sentences[o.value] ?? 0}`).join(' \u00b7 ')}</div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.5 }}>
          Nothing loads until you press a button. Items already cached are skipped, so you can run it again.
          Merriam-Webster stops at its daily limit and you can continue the next day.
          Cambridge opens a background tab and stops if the site refuses.
          Keep this tab open while it loads.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-clay" style={{ fontSize: 13 }} disabled={running} onClick={() => void loadAll()}>
            Load all sounds
          </button>
          {running && (
            <button type="button" className="btn btn-ghost" style={{ fontSize: 13 }} onClick={job.cancel}>
              Cancel
            </button>
          )}
        </div>
        {job.scope === null && <PreloadStatus progress={progress} />}
      </div>
    </details>
  );
}
