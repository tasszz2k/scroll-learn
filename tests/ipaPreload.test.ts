import { describe, expect, it } from 'vitest';
import type { Phoneme } from '../src/dashboard/components/shadow/ipa/phonemes';
import {
  buildPreloadItems,
  countSentenceChars,
  DEFAULT_PRELOAD_OPTIONS,
  type PreloadItem,
} from '../src/dashboard/components/shadow/ipa/preloadPlan';
import {
  runPreload,
  type PreloadDeps,
  type PreloadProgress,
} from '../src/dashboard/components/shadow/ipa/preloadRunner';

function sound(symbol: string, extra: Partial<Phoneme> = {}): Phoneme {
  return {
    symbol,
    name: symbol,
    type: 'vowel',
    group: 'g',
    exampleWords: ['Sheep', 'green'],
    minimalPairs: [['sheep', 'ship']],
    description: '',
    mouthHint: '',
    sentences: ['Please eat the green beans.'],
    spellingPatterns: [{ pattern: 'ee', examples: ['green', 'tree'] }],
    ...extra,
  } as Phoneme;
}

describe('buildPreloadItems', () => {
  it('lists words once, lowercased, with pairs and spelling examples', () => {
    const items = buildPreloadItems([sound('iː')], { words: true, sentences: false });
    expect(items.map((i) => i.text)).toEqual(['sheep', 'green', 'ship', 'tree']);
    expect(items.every((i) => i.kind === 'word')).toBe(true);
  });

  it('adds sentences and dedups across sounds', () => {
    const items = buildPreloadItems([sound('iː'), sound('ɪ')], { words: true, sentences: true });
    expect(items.filter((i) => i.kind === 'sentence')).toHaveLength(1);
    expect(items.filter((i) => i.text === 'green')).toHaveLength(1);
  });

  it('respects the words and sentences switches', () => {
    expect(buildPreloadItems([sound('iː')], { words: false, sentences: true }).map((i) => i.kind)).toEqual(['sentence']);
  });

  it('counts sentence characters only', () => {
    const items = buildPreloadItems([sound('iː')], { words: true, sentences: true });
    expect(countSentenceChars(items)).toBe('Please eat the green beans.'.length);
  });
});

function makeDeps(over: Partial<PreloadDeps> = {}): PreloadDeps {
  return {
    hasWord: async () => false,
    loadWord: async () => 'loaded',
    mwLimitReached: async () => false,
    hasSentence: async () => false,
    loadSentence: async () => undefined,
    ...over,
  };
}

const items: PreloadItem[] = [
  { kind: 'word', text: 'sheep', symbol: 'iː' },
  { kind: 'word', text: 'ship', symbol: 'iː' },
  { kind: 'sentence', text: 'One.', symbol: 'iː' },
  { kind: 'sentence', text: 'Two.', symbol: 'iː' },
];

describe('runPreload', () => {
  it('loads everything and reports counts', async () => {
    const seen: PreloadProgress[] = [];
    const out = await runPreload(items, DEFAULT_PRELOAD_OPTIONS, makeDeps(), new AbortController().signal, 'All sounds', (p) => seen.push(p));
    expect(out.state).toBe('done');
    expect(out.downloaded).toBe(4);
    expect(out.done).toBe(4);
    expect(seen.length).toBeGreaterThan(2);
  });

  it('skips cached items without loading them', async () => {
    let loads = 0;
    const out = await runPreload(
      items,
      DEFAULT_PRELOAD_OPTIONS,
      makeDeps({
        hasWord: async () => true,
        hasSentence: async () => true,
        loadWord: async () => { loads++; return 'loaded'; },
        loadSentence: async () => { loads++; },
      }),
      new AbortController().signal,
      'x',
      () => undefined,
    );
    expect(out.alreadyCached).toBe(4);
    expect(loads).toBe(0);
  });

  it('records a word with no clip as failed, not fatal', async () => {
    const out = await runPreload(
      items,
      DEFAULT_PRELOAD_OPTIONS,
      makeDeps({ loadWord: async (w) => (w === 'ship' ? 'missing' : 'loaded') }),
      new AbortController().signal,
      'x',
      () => undefined,
    );
    expect(out.state).toBe('done');
    expect(out.failed).toBe(1);
    expect(out.failures[0].text).toBe('ship');
  });

  it('stops when Merriam-Webster hits its daily limit', async () => {
    const out = await runPreload(
      items,
      { ...DEFAULT_PRELOAD_OPTIONS, wordSource: 'mw' },
      makeDeps({ mwLimitReached: async () => true }),
      new AbortController().signal,
      'x',
      () => undefined,
    );
    expect(out.state).toBe('paused');
    expect(out.message).toMatch(/Merriam-Webster/);
  });

  it('stops after three sentence failures in a row', async () => {
    const many: PreloadItem[] = Array.from({ length: 8 }, (_, i) => ({ kind: 'sentence', text: `S${i}`, symbol: 'iː' }));
    let calls = 0;
    const out = await runPreload(
      many,
      DEFAULT_PRELOAD_OPTIONS,
      makeDeps({ loadSentence: async () => { calls++; throw new Error('401 bad key'); } }),
      new AbortController().signal,
      'x',
      () => undefined,
    );
    expect(out.state).toBe('paused');
    expect(out.message).toMatch(/401 bad key/);
    expect(calls).toBeLessThan(8);
  });

  it('ends as cancelled when aborted', async () => {
    const controller = new AbortController();
    const out = await runPreload(
      items,
      DEFAULT_PRELOAD_OPTIONS,
      makeDeps({ loadWord: async () => { controller.abort(); return 'loaded'; } }),
      controller.signal,
      'x',
      () => undefined,
    );
    expect(out.state).toBe('cancelled');
  });
});
