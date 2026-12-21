import type { TTSJobStage } from '../../../../common/types';
import ReadinessPill from '../ReadinessPill';
import type { SentenceVoice } from './useSentenceVoice';

interface SentenceEnginePickerProps {
  voice: SentenceVoice;
  total: number;
}

function describeStage(stage: TTSJobStage, queuePosition?: number): string {
  if (stage === 'queued') return queuePosition != null ? `Queued, position ${queuePosition}` : 'Queued';
  if (stage === 'capturing') return 'Fetching audio';
  return 'Generating audio';
}

export default function SentenceEnginePicker({ voice, total }: SentenceEnginePickerProps) {
  const { providerId, setProviderId, cached, available, enableKokoroLocal, status } = voice;
  const webActive = providerId === 'web-speech';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          flexWrap: 'wrap',
          padding: '6px 10px',
          background: 'var(--paper-2, #f0eada)',
          border: '1px solid var(--rule)',
          borderRadius: 8,
        }}
      >
        <span className="mono" style={{ fontSize: 10, color: 'var(--ink-4)', letterSpacing: '.12em' }}>
          VOICE
        </span>
        <ReadinessPill
          label="ElevenLabs"
          ready={cached['elevenlabs-api']}
          total={total}
          unitLabel="sentences"
          active={providerId === 'elevenlabs-api'}
          disabled={!available['elevenlabs-api'] && providerId !== 'elevenlabs-api'}
          disabledHint="ElevenLabs: add an API key in Settings to use it."
          onClick={() => setProviderId('elevenlabs-api')}
        />
        <ReadinessPill
          label="Kokoro"
          ready={cached['kokoro-api']}
          total={total}
          unitLabel="sentences"
          active={providerId === 'kokoro-api'}
          disabled={!available['kokoro-api'] && providerId !== 'kokoro-api'}
          disabledHint="Kokoro: add a Hugging Face token in Settings to use it."
          onClick={() => setProviderId('kokoro-api')}
        />
        {enableKokoroLocal && (
          <ReadinessPill
            label="Kokoro Local"
            ready={cached['kokoro-local']}
            total={total}
            unitLabel="sentences"
            active={providerId === 'kokoro-local'}
            onClick={() => setProviderId('kokoro-local')}
          />
        )}
        <button
          type="button"
          onClick={() => setProviderId('web-speech')}
          className="mono"
          style={{
            padding: '2px 10px',
            fontSize: 11,
            background: webActive ? 'var(--clay, #C96442)' : 'transparent',
            border: (webActive ? '1.5px solid ' : '1px solid ') + (webActive ? 'var(--clay-deep, #b1502d)' : 'var(--rule)'),
            borderRadius: 999,
            color: webActive ? '#fff' : 'var(--ink-3)',
            fontWeight: webActive ? 700 : 500,
            letterSpacing: '.04em',
            cursor: 'pointer',
            boxShadow: webActive ? '0 0 0 2px rgba(201, 100, 66, 0.25)' : 'none',
          }}
          title="Browser voice. Instant, but quality depends on your system."
        >
          WEB SPEECH
        </button>
      </div>
      {status.kind === 'working' && (
        <div className="mono" style={{ fontSize: 11, color: 'var(--ink-4)' }}>
          {describeStage(status.stage, status.queuePosition)}...
        </div>
      )}
      {status.kind === 'error' && (
        <div style={{ fontSize: 11, color: 'var(--bad, #b3261e)' }}>
          {status.message} Playing with the next engine.
        </div>
      )}
    </div>
  );
}
