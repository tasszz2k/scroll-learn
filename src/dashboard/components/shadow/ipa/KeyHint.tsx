// Small keycap shown on a button to tell the learner its shortcut.
export default function KeyHint({ children }: { children: string }) {
  return (
    <kbd
      className="mono"
      style={{
        marginLeft: 6,
        padding: '0 5px',
        fontSize: 10,
        lineHeight: '16px',
        border: '1px solid var(--rule)',
        borderBottomWidth: 2,
        borderRadius: 3,
        background: 'var(--card)',
        color: 'var(--ink-3)',
        fontWeight: 400,
      }}
    >
      {children}
    </kbd>
  );
}
