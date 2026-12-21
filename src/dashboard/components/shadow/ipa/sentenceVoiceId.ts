import { fetchAvailableVoices } from '../../../../common/tts/elevenlabsApi';
import { loadSpeakerVoicePins } from '../readiness';

// Same fallback voice the Shadow player uses for Kokoro.
export const DEFAULT_KOKORO_VOICE = 'af_heart';
// Shadow practice pins voices per speaker. A sentence has one speaker, and
// speaker "A" is the first one, so its pin gives the same voice and the same
// cache entries as a one-person script.
const SPEAKER = 'A';

// Both Kokoro engines take the same voice ids and share one pin namespace.
export function resolveKokoroVoice(): string {
  return loadSpeakerVoicePins('kokoro-api')[SPEAKER] || DEFAULT_KOKORO_VOICE;
}

// null when the account has no usable voice (no key, or none added yet).
export async function resolveElevenVoice(): Promise<string | null> {
  const pin = loadSpeakerVoicePins('elevenlabs-api')[SPEAKER];
  if (pin) return pin;
  const voices = await fetchAvailableVoices();
  return voices[0]?.voice_id ?? null;
}
