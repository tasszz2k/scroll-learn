export interface ReadinessPillProps {
  label: string;
  ready: number | null;
  total: number;
  active: boolean;
  onClick: () => void;
  // Noun used in the hover text; sentence practice counts sentences.
  unitLabel?: string;
  // Engine cannot run (for example no API key). Never set on the active pill.
  disabled?: boolean;
  disabledHint?: string;
}

export default function ReadinessPill({ label, ready, total, active, onClick, unitLabel = 'lines', disabled = false, disabledHint }: ReadinessPillProps) {
  const pct = ready != null && total > 0 ? Math.round((ready / total) * 100) : 0;
  const fullyReady = ready != null && ready === total && total > 0;

  // Active is the dominant signal -- the user always needs to know which
  // engine is rendering audio, even if multiple are fully cached. Readiness
  // is preserved via the green ✓ icon (and a subtle green tint on inactive
  // ready pills), but the clay border + filled background only appear on
  // the active pill so it's unambiguous which engine is selected.
  const borderColor = active
    ? 'var(--clay-deep, #b1502d)'
    : (fullyReady ? 'var(--ok, #2e7d32)' : 'var(--rule)');
  const textColor = active
    ? '#fff'
    : (fullyReady ? 'var(--ok, #2e7d32)' : 'var(--ink-3)');
  const bgColor = active
    ? 'var(--clay, #C96442)'
    : (fullyReady ? 'rgba(46, 125, 50, 0.08)' : 'transparent');
  // The progress fill bar lives BEHIND the label and shows cache coverage.
  // On active pills it's a darker tint of the clay so percentages read
  // against the filled background; on inactive ready pills it's the green
  // tint we had before.
  const fillColor = active
    ? 'rgba(0, 0, 0, 0.10)'
    : (fullyReady ? 'rgba(46, 125, 50, 0.18)' : 'rgba(201, 100, 66, 0.10)');

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="mono"
      title={
        disabled
          ? (disabledHint ?? `${label}: not available.`)
          : ready == null
          ? `${label}: scanning cache...`
          : active
            ? `${label}: ACTIVE engine. ${ready} of ${total} ${unitLabel} cached.`
            : fullyReady
              ? `${label}: all ${total} ${unitLabel} cached -- ready to play instantly. Click to switch engine.`
              : `${label}: ${ready} of ${total} ${unitLabel} cached (${pct}%). Click to switch engine.`
      }
      style={{
        position: 'relative',
        padding: '2px 10px',
        fontSize: 11,
        background: bgColor,
        border: (active ? '1.5px solid ' : '1px solid ') + borderColor,
        borderRadius: 999,
        color: textColor,
        letterSpacing: '.04em',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        overflow: 'hidden',
        fontWeight: active ? 700 : (fullyReady ? 600 : 500),
        // Active pill gets the strongest emphasis: filled clay bg + a soft
        // halo so it pops out when adjacent to ready-but-inactive pills.
        boxShadow: active
          ? '0 0 0 2px rgba(201, 100, 66, 0.25)'
          : (fullyReady ? '0 0 0 2px rgba(46, 125, 50, 0.10)' : 'none'),
      }}
    >
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: ready != null ? `${pct}%` : '0%',
          background: fillColor,
          transition: 'width 200ms ease',
          pointerEvents: 'none',
        }}
      />
      <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        {fullyReady && (
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 12,
              height: 12,
              borderRadius: 999,
              // White-on-clay when this is the active engine so the check
              // stays legible against the filled background; green outside
              // a circle when inactive-but-ready.
              background: active ? 'rgba(255, 255, 255, 0.9)' : 'var(--ok, #2e7d32)',
              color: active ? 'var(--clay-deep, #b1502d)' : '#fff',
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: 0,
              lineHeight: 1,
            }}
          >
            ✓
          </span>
        )}
        <span>
          {label.toUpperCase()} {ready == null ? '...' : `${ready}/${total}`}
        </span>
      </span>
    </button>
  );
}
