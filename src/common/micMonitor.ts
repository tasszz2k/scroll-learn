// Microphone pre-check and level meter. Starting the mic ourselves lets the UI
// prove the mic works (device name, live level) before speech recognition
// runs, and lets us tell "no sound reached the mic" apart from "sound, but no
// words". It can also record the take for the optional Gemini grader.

export type MicErrorCode = 'denied' | 'no-device' | 'unsupported' | 'other';

export interface MicError extends Error {
  code: MicErrorCode;
}

function micError(code: MicErrorCode, message: string): MicError {
  const err = new Error(message) as MicError;
  err.code = code;
  return err;
}

export interface MicSession {
  deviceLabel: string;
  // Highest level (0 to 1) seen since the session started.
  peak: () => number;
  // Stops recording and resolves with the take (null when not recording).
  stopRecording: () => Promise<Blob | null>;
  stop: () => void;
}

export interface StartMicOptions {
  onLevel?: (level: number) => void;
  record?: boolean;
}

export function describeMicError(err: unknown): MicError {
  if (err && typeof err === 'object' && 'code' in err) return err as MicError;
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return micError('denied', 'Microphone permission is blocked. Allow the microphone for this page in Chrome site settings.');
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return micError('no-device', 'No microphone found. Plug one in or pick an input device in system settings.');
  }
  return micError('other', err instanceof Error ? err.message : 'Could not open the microphone.');
}

export async function startMicMonitor(opts: StartMicOptions = {}): Promise<MicSession> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    throw micError('unsupported', 'This browser cannot open the microphone.');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    throw describeMicError(err);
  }

  const track = stream.getAudioTracks()[0];
  const deviceLabel = track?.label || 'Default microphone';

  let ctx: AudioContext | null = null;
  let timer: number | null = null;
  let peak = 0;
  try {
    ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    timer = window.setInterval(() => {
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      // Scale so normal speech lands around 0.4 to 0.9.
      const level = Math.min(1, Math.sqrt(sum / buf.length) * 4);
      if (level > peak) peak = level;
      opts.onLevel?.(level);
    }, 50);
  } catch {
    // The meter is a nicety; recognition still works without it.
  }

  let recorder: MediaRecorder | null = null;
  const chunks: Blob[] = [];
  if (opts.record && typeof MediaRecorder !== 'undefined') {
    try {
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.start();
    } catch {
      recorder = null;
    }
  }

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timer !== null) window.clearInterval(timer);
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
    stream.getTracks().forEach((t) => t.stop());
    try { void ctx?.close(); } catch { /* ignore */ }
    opts.onLevel?.(0);
  };

  return {
    deviceLabel,
    peak: () => peak,
    stopRecording: () =>
      new Promise<Blob | null>((resolve) => {
        if (!recorder || recorder.state === 'inactive') {
          resolve(chunks.length ? new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' }) : null);
          return;
        }
        const r = recorder;
        r.onstop = () => resolve(chunks.length ? new Blob(chunks, { type: r.mimeType || 'audio/webm' }) : null);
        try { r.stop(); } catch { resolve(null); }
      }),
    stop,
  };
}
