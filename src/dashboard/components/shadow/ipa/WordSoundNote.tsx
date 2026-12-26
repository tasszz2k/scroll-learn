import { cambridgeUrl } from '../../../../common/pronAudio/playWord';
import { SOURCE_LABELS } from '../../../../common/pronAudio/sources';
import type { PlayedSource } from '../../../../common/pronAudio/playWord';
import Select from '../../Select';
import type { WordPlayer } from './useWordPlayer';

interface WordSoundNoteProps {
  player: WordPlayer;
  // Only show the note for this word (the player may hold a different one).
  word: string;
  // The Cambridge URL contains the word, so a quiz hides it until answered.
  hideCheck?: boolean;
}

// Labels for sources that sources.ts may not list yet.
const EXTRA_LABELS: Record<string, string> = {
  mw: 'Merriam-Webster',
  opendict: 'Open Dictionary',
};

function sourceLabel(source: string): string {
  return EXTRA_LABELS[source] ?? (SOURCE_LABELS as Record<string, string>)[source] ?? source;
}

const SOURCE_IDS = Object.keys(SOURCE_LABELS) as PlayedSource[];

// Small line under a Listen button: which source played, a dropdown to play
// another one, the clip credit, and a link to check the word on Cambridge.
export default function WordSoundNote({ player, word, hideCheck }: WordSoundNoteProps) {
  const lower = word.trim().toLowerCase();
  if (!lower) return null;
  const credit = player.credit;
  const creditText = credit && (credit.author || credit.license)
    ? `by ${[credit.author, credit.license].filter(Boolean).join(', ')}`
    : null;
  const active = player.word === lower && player.source !== null;
  return (
    <div className="mono" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: 11, color: 'var(--ink-4)', marginTop: 6 }}>
      {active && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          Sound:
          <Select<PlayedSource>
            size="sm"
            ariaLabel="Sound source"
            title="Play this word from another source"
            value={player.missed ?? player.source!}
            options={SOURCE_IDS.map((id) => ({ value: id, label: sourceLabel(id) }))}
            onChange={(id) => player.choose(id)}
            menuWidth={210}
          />
        </span>
      )}
      {active && player.missed && (
        <span>
          {sourceLabel(player.missed)} has no clip for this word. Playing {player.source === 'tts' ? 'the browser voice' : sourceLabel(player.source!)}.
          {player.missed === 'cambridge' && ' Open the word on Cambridge once to save it.'}
        </span>
      )}
      {active && creditText && <span>{creditText}</span>}
      {!hideCheck && <a href={cambridgeUrl(lower)} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--clay-deep, #b1502d)' }}>
        Check on Cambridge
      </a>}
    </div>
  );
}
