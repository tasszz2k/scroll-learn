import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

interface FakeSource {
  buffer: unknown;
  connect: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
}

let contexts = 0;
let sources: FakeSource[] = [];

class FakeAudioContext {
  state = 'running';
  destination = {};
  constructor() { contexts++; }
  resume = vi.fn(async () => undefined);
  decodeAudioData = vi.fn(async (data: ArrayBuffer) => ({
    bytes: data.byteLength,
    magic: String.fromCharCode(...new Uint8Array(data, 0, 4)),
  }));
  createGain() {
    return { gain: { value: 1 }, connect: vi.fn() };
  }
  createBufferSource() {
    const source: FakeSource = { buffer: null, connect: vi.fn((node: unknown) => node), start: vi.fn() };
    sources.push(source);
    return source;
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('playAnswerSound', () => {
  beforeEach(() => {
    vi.resetModules();
    contexts = 0;
    sources = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('plays a different Ogg clip for right and wrong', async () => {
    const { playAnswerSound } = await import('../src/common/answerSound');
    playAnswerSound(true);
    await flush();
    playAnswerSound(false);
    await flush();

    const [right, wrong] = sources.map((s) => s.buffer as { bytes: number; magic: string });
    expect(sources.every((s) => s.start.mock.calls.length === 1)).toBe(true);
    expect(right.magic).toBe('OggS');
    expect(wrong.magic).toBe('OggS');
    expect(right.bytes).not.toBe(wrong.bytes);
    expect(contexts).toBe(1);
  });

  it('stays silent when the setting is off', async () => {
    const { playAnswerSound } = await import('../src/common/answerSound');
    playAnswerSound(true, false);
    await flush();
    expect(contexts).toBe(0);
    expect(sources).toHaveLength(0);
  });

  it('does not throw when the browser has no Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { playAnswerSound } = await import('../src/common/answerSound');
    expect(() => playAnswerSound(true)).not.toThrow();
    await flush();
  });
});
