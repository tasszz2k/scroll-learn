import { describe, expect, it } from 'vitest';
import type { FocusSnapshot, FocusTab, MinuteDelta, TrackerState } from '../src/common/focus/tracking';
import { EMPTY_TRACKER, MINUTE_MS, advance, countedTargets } from '../src/common/focus/tracking';
import { sumBuckets } from '../src/common/focus/aggregate';
import { classify } from '../src/common/focus/classify';
import { DEFAULT_SETTINGS } from '../src/common/types';

const T0 = new Date(2026, 11, 10, 10, 0).getTime();
const cls = (domain: string, when: number) => classify(domain, when, DEFAULT_SETTINGS);

function tab(windowId: number, url: string, extra: Partial<FocusTab> = {}): FocusTab {
  return { tabId: windowId * 100, windowId, url, incognito: false, audible: false, ...extra };
}

function snap(partial: Partial<FocusSnapshot>): FocusSnapshot {
  return { focusedWindowId: 1, idleState: 'active', activeTabs: [], trackIncognito: false, ...partial };
}

// Runs a timeline of [offset ms from T0, snapshot] events with a heartbeat
// every minute in between, the way the background alarm does.
function run(events: Array<[number, FocusSnapshot]>, endAt: number): MinuteDelta[] {
  let state: TrackerState = EMPTY_TRACKER;
  const out: MinuteDelta[] = [];
  let current = events[0][1];
  let i = 0;
  for (let t = 0; t <= endAt; t += 1000) {
    let changed = false;
    while (i < events.length && events[i][0] === t) {
      current = events[i][1];
      i++;
      changed = true;
    }
    if (changed || t % MINUTE_MS === 0 || t === endAt) {
      const r = advance(state, T0 + t, countedTargets(current), cls);
      state = r.state;
      out.push(...r.deltas);
    }
  }
  return out;
}

function total(deltas: MinuteDelta[]) {
  return sumBuckets(deltas.map(d => d.bucket));
}

describe('countedTargets', () => {
  it('counts the focused tab and audible active tabs, never background tabs (AC-12)', () => {
    const s = snap({
      focusedWindowId: 2,
      activeTabs: [
        tab(1, 'https://www.youtube.com/watch', { audible: true }),
        tab(2, 'https://github.com/a/b'),
      ],
    });
    expect(countedTargets(s)).toEqual([
      { domain: 'youtube.com', kind: 'audible' },
      { domain: 'github.com', kind: 'focused' },
    ]);
  });

  it('counts a focused audible tab once', () => {
    const s = snap({ activeTabs: [tab(1, 'https://youtube.com/', { audible: true })] });
    expect(countedTargets(s)).toEqual([{ domain: 'youtube.com', kind: 'focused' }]);
  });

  it('never counts browser pages (new tab, settings, extension pages)', () => {
    for (const url of ['chrome://newtab/', 'chrome://settings/', 'chrome-extension://abc/index.html#stats']) {
      expect(countedTargets(snap({ activeTabs: [tab(1, url, { audible: true })] }))).toEqual([]);
    }
  });

  it('skips incognito unless turned on', () => {
    const tabs = [tab(1, 'https://reddit.com/', { incognito: true })];
    expect(countedTargets(snap({ activeTabs: tabs }))).toEqual([]);
    expect(countedTargets(snap({ activeTabs: tabs, trackIncognito: true }))).toHaveLength(1);
  });
});

describe('advance timelines', () => {
  const youtube = [tab(1, 'https://www.youtube.com/watch')];

  it('AC-1: 10 minutes of YouTube count as 10 Distracting minutes', () => {
    const t = total(run([[0, snap({ activeTabs: youtube })]], 10 * MINUTE_MS));
    expect(t.active).toBe(10 * MINUTE_MS);
    expect(t.distracting).toBe(10 * MINUTE_MS);
    expect(t.d['youtube.com'].f).toBe(10 * MINUTE_MS);
  });

  it('AC-2: another app in front with a paused YouTube tab counts nothing', () => {
    const t = total(run([[0, snap({ focusedWindowId: null, activeTabs: youtube })]], 15 * MINUTE_MS));
    expect(t.active).toBe(0);
  });

  it('AC-3: a silent focused tab while idle counts nothing', () => {
    const t = total(run([[0, snap({ idleState: 'idle', activeTabs: youtube })]], 5 * MINUTE_MS));
    expect(t.active).toBe(0);
  });

  it('AC-4: a playing video while idle counts as Distracting', () => {
    const playing = [tab(1, 'https://www.youtube.com/watch', { audible: true })];
    const t = total(run([[0, snap({ idleState: 'idle', activeTabs: playing })]], 5 * MINUTE_MS));
    expect(t.distracting).toBe(5 * MINUTE_MS);
    expect(t.d['youtube.com'].a).toBe(5 * MINUTE_MS);
  });

  it('AC-5: a screen lock stops counting', () => {
    const playing = [tab(1, 'https://www.youtube.com/watch', { audible: true })];
    const t = total(
      run(
        [
          [0, snap({ activeTabs: playing })],
          [2 * MINUTE_MS, snap({ idleState: 'locked', activeTabs: playing })],
        ],
        6 * MINUTE_MS,
      ),
    );
    expect(t.active).toBe(2 * MINUTE_MS);
  });

  it('AC-12: focused and audible time both count, active is clock time', () => {
    const s = snap({
      focusedWindowId: 2,
      activeTabs: [
        tab(1, 'https://www.youtube.com/watch', { audible: true }),
        tab(2, 'https://github.com/'),
      ],
    });
    const t = total(run([[0, s]], 10 * MINUTE_MS));
    expect(t.active).toBe(10 * MINUTE_MS);
    expect(t.d['youtube.com'].a).toBe(10 * MINUTE_MS);
    expect(t.d['github.com'].f).toBe(10 * MINUTE_MS);
    expect(t.distracting + t.neutral).toBe(20 * MINUTE_MS);
  });

  it('starts a new segment when the URL changes (FR-5)', () => {
    const t = total(
      run(
        [
          [0, snap({ activeTabs: youtube })],
          [3 * MINUTE_MS + 30_000, snap({ activeTabs: [tab(1, 'https://github.com/')] })],
        ],
        5 * MINUTE_MS,
      ),
    );
    expect(t.d['youtube.com'].f).toBe(3 * MINUTE_MS + 30_000);
    expect(t.d['github.com'].f).toBe(90_000);
  });

  it('splits time over clock minutes', () => {
    const start: TrackerState = { targets: [{ domain: 'x.com', kind: 'focused' }], since: T0 + 30_000, lastHeartbeatAt: T0 + 30_000 };
    const r = advance(start, T0 + 90_000, [], cls);
    expect(r.deltas.map(d => d.bucket.active)).toEqual([30_000, 30_000]);
  });

  it('NFR-5: after a 10 minute gap, at most 1 minute is lost or added', () => {
    const start: TrackerState = { targets: [{ domain: 'x.com', kind: 'focused' }], since: T0, lastHeartbeatAt: T0 };
    const r = advance(start, T0 + 10 * MINUTE_MS, [{ domain: 'x.com', kind: 'focused' }], cls);
    const t = total(r.deltas);
    expect(t.active).toBe(MINUTE_MS);
    expect(r.state.since).toBe(T0 + 10 * MINUTE_MS);
  });

  it('ignores a clock that moved backwards', () => {
    const start: TrackerState = { targets: [{ domain: 'x.com', kind: 'focused' }], since: T0, lastHeartbeatAt: T0 };
    const r = advance(start, T0 - 5000, [], cls);
    expect(r.deltas).toEqual([]);
  });
});
