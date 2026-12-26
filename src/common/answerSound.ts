/**
 * Short sound effect for a right or wrong quiz answer.
 *
 * Web Audio on decoded bytes, not an <audio> element: host pages such as
 * Facebook restrict media sources with CSP, and a content script cannot fetch
 * its own asset files.
 */
import { RIGHT_SOUND_BASE64, WRONG_SOUND_BASE64 } from './answerSoundData';

// The clips peak near 0 dB, which is harsh next to speech.
const VOLUME = 0.4;

let context: AudioContext | null = null;
const buffers = new Map<boolean, Promise<AudioBuffer>>();

function toBytes(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function play(correct: boolean): Promise<void> {
  if (typeof AudioContext === 'undefined') return;
  const ctx = context ?? (context = new AudioContext());
  if (ctx.state === 'suspended') await ctx.resume();

  let buffer = buffers.get(correct);
  if (!buffer) {
    buffer = ctx.decodeAudioData(toBytes(correct ? RIGHT_SOUND_BASE64 : WRONG_SOUND_BASE64));
    buffers.set(correct, buffer);
  }

  const source = ctx.createBufferSource();
  source.buffer = await buffer;
  const gain = ctx.createGain();
  gain.gain.value = VOLUME;
  source.connect(gain).connect(ctx.destination);
  source.start();
}

export function playAnswerSound(correct: boolean, enabled = true): void {
  if (!enabled) return;
  // A missing sound must never break grading.
  void play(correct).catch(() => undefined);
}
