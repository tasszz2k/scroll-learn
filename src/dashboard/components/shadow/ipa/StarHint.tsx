import type { IpaProgressEntry } from '../../../../common/types';
import { LISTEN_TARGET, SPEAK_TARGET, soundSummary } from './pathSummary';

// Shows the star rule with the learner's own numbers, so they can see which
// half to practice next.
export default function StarHint({ entry }: { entry: IpaProgressEntry | undefined }) {
  const { listenPoints, speakPoints } = soundSummary(entry);
  const rows = [
    {
      part: 'Listening',
      points: listenPoints,
      done: `${entry?.correct ?? 0} of ${entry?.total ?? 0} right`,
      full: `${LISTEN_TARGET}+ answers, all right`,
    },
    {
      part: 'Speaking',
      points: speakPoints,
      done: `${entry?.productionCorrect ?? 0} of ${entry?.productionTotal ?? 0} right`,
      full: `${SPEAK_TARGET}+ attempts, all right`,
    },
  ];
  return (
    <details style={{ fontSize: 12, color: 'var(--ink-3)' }}>
      <summary style={{ cursor: 'pointer' }}>How stars are counted</summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, lineHeight: 1.5 }}>
        <div>1 star = 20 points. Listening gives up to 50 points, speaking up to 50.</div>
        {rows.map((r) => (
          <div key={r.part}>
            <strong>{r.part}: {r.points} / 50</strong> ({r.done}). For 50: {r.full}.
          </div>
        ))}
        <div>Points for each half = accuracy x share of the target count you reached x 50.</div>
        <div>Listening counts the minimal-pair drill and the spelling quiz. Speaking counts the first try on each word, and on each sentence after Type it.</div>
      </div>
    </details>
  );
}
