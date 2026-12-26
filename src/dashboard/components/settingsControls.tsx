import { useState, type ReactNode } from 'react';

// `stacked` puts the controls under the text, for forms wider than the
// 280px control column (they would otherwise overflow onto the hint).
export function Row({ label, hint, last, stacked, children }: { label: string; hint: ReactNode; last?: boolean; stacked?: boolean; children: ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: stacked ? '1fr' : '1fr 280px',
        gap: stacked ? 14 : 32,
        padding: '20px 0',
        borderBottom: last ? 'none' : '1px solid var(--rule)',
        alignItems: 'center',
      }}
    >
      <div>
        <div className="serif" style={{ fontSize: 16, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 3, lineHeight: 1.45 }}>{hint}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: stacked ? 'flex-start' : 'flex-end', minWidth: 0 }}>{children}</div>
    </div>
  );
}

export function ToggleControl({ on, onClick, label, ariaLabel }: { on: boolean; onClick: () => void; label?: { on: string; off: string }; ariaLabel?: string }) {
  const text = label ? (on ? label.on : label.off) : (on ? 'enabled' : 'disabled');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      aria-label={ariaLabel}
      className="settings-toggle"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        padding: '8px 14px 8px 16px',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        minWidth: 180,
        justifyContent: 'space-between',
        cursor: 'pointer',
        font: 'inherit',
        color: 'inherit',
      }}
    >
      <span className="mono" style={{ fontSize: 11, color: on ? 'var(--clay-deep)' : 'var(--ink-3)', letterSpacing: '.1em', textTransform: 'uppercase' }}>{text}</span>
      <span className={'switch-editorial' + (on ? ' on' : '')} aria-hidden style={{ pointerEvents: 'none' }} />
    </button>
  );
}

export function FieldInput({ value, onChange, mono, placeholder, secret, alignLeft, wide, ariaLabel }: { value: string; onChange: (v: string) => void; mono?: boolean; placeholder?: string; secret?: boolean; alignLeft?: boolean; wide?: boolean; ariaLabel?: string }) {
  // Secrets render masked by default with a small reveal toggle. Browsers
  // also avoid autofill / spellcheck / password-manager prompts on
  // type="password", which is what we want for an HF token field.
  const [revealed, setRevealed] = useState(false);
  const isSecret = !!secret;
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        border: '1px solid var(--rule-2)',
        borderRadius: 8,
        background: 'var(--card)',
        minWidth: wide ? 340 : 220,
        height: 40,
        overflow: 'hidden',
      }}
    >
      <input
        type={isSecret && !revealed ? 'password' : 'text'}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={mono ? 'mono' : 'serif'}
        autoComplete={isSecret ? 'off' : undefined}
        spellCheck={isSecret ? false : undefined}
        style={{
          width: '100%',
          textAlign: alignLeft ? 'left' : 'right',
          padding: '0 14px',
          background: 'transparent',
          border: 'none',
          outline: 'none',
          fontSize: mono ? 13 : 15,
          fontWeight: 600,
          letterSpacing: mono ? '.05em' : 'normal',
          color: 'var(--ink)',
          height: '100%',
        }}
      />
      {isSecret && (
        <button
          type="button"
          onClick={() => setRevealed(r => !r)}
          aria-label={revealed ? 'Hide token' : 'Show token'}
          title={revealed ? 'Hide token' : 'Show token'}
          className="mono"
          style={{
            border: 'none',
            background: 'transparent',
            cursor: 'pointer',
            color: 'var(--ink-3)',
            fontSize: 11,
            padding: '0 12px',
            height: '100%',
            borderLeft: '1px solid var(--rule-2)',
            letterSpacing: '.06em',
          }}
        >
          {revealed ? 'HIDE' : 'SHOW'}
        </button>
      )}
    </div>
  );
}
