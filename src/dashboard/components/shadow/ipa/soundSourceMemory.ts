import type { PlayedSource } from '../../../../common/pronAudio/playWord';

const STORAGE_KEY = 'scroll-learn:ipa-sound-source';

function readAll(): Record<string, PlayedSource> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') ?? {}) as Record<string, PlayedSource>;
  } catch {
    return {};
  }
}

export function getSoundSource(symbol: string): PlayedSource | undefined {
  return readAll()[symbol];
}

export function saveSoundSource(symbol: string, source: PlayedSource): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readAll(), [symbol]: source }));
  } catch {
    // Blocked or full storage only loses the memory, so playback goes on.
  }
}
