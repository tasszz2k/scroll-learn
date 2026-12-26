// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.youtube.com/"}

import { describe, it, expect, afterEach } from 'vitest';
import { startBlocker, stopBlocker, updateBlocker } from '../src/content/blocker';
import { DEFAULT_SETTINGS, type Settings } from '../src/common/types';

const on: Settings = { ...DEFAULT_SETTINGS, hideYouTubePlayables: true };
const off: Settings = { ...DEFAULT_SETTINGS, hideYouTubePlayables: false };

// Shape of the home feed: rich sections and rich items are siblings in the grid.
// The shelf title is left in English here, but the code must not depend on it.
const PLAYABLES_SECTION =
  '<ytd-rich-section-renderer id="playables-section">' +
  '<ytd-rich-shelf-renderer id="playables-shelf">' +
  '<span id="title">YouTube Playables</span>' +
  '<a id="view-all" href="/playables">View all</a>' +
  '<a class="card" href="/playables/UgkxExampleGameId">Claw Master</a>' +
  '</ytd-rich-shelf-renderer>' +
  '</ytd-rich-section-renderer>';

const ORDINARY_SECTION =
  '<ytd-rich-section-renderer id="ordinary-section">' +
  '<ytd-rich-shelf-renderer id="ordinary-shelf">' +
  '<span id="title">Latest posts</span>' +
  '<a href="/watch?v=abc">A video</a>' +
  '</ytd-rich-shelf-renderer>' +
  '</ytd-rich-section-renderer>';

const VIDEO_CARD =
  '<ytd-rich-item-renderer id="video-card"><a href="/watch?v=xyz">A video</a></ytd-rich-item-renderer>';

function mountHome() {
  document.body.innerHTML =
    '<ytd-app><ytd-rich-grid-renderer id="grid">' +
    VIDEO_CARD + PLAYABLES_SECTION + ORDINARY_SECTION +
    '</ytd-rich-grid-renderer></ytd-app>';
}

function flushObserver() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function isHidden(id: string) {
  const el = document.getElementById(id)!;
  return el.hasAttribute('data-sl-hidden') || el.style.display === 'none';
}

describe('YouTube Playables hiding', () => {
  afterEach(() => {
    stopBlocker();
    document.body.innerHTML = '';
  });

  it('hides the whole playables section, not only the shelf inside it', () => {
    mountHome();
    startBlocker(on);

    expect(isHidden('playables-section')).toBe(true);
  });

  it('leaves ordinary shelves and video cards alone', () => {
    mountHome();
    startBlocker(on);

    expect(isHidden('ordinary-section')).toBe(false);
    expect(isHidden('ordinary-shelf')).toBe(false);
    expect(isHidden('video-card')).toBe(false);
    expect(isHidden('grid')).toBe(false);
  });

  it('hides a playables section added after the page loaded', async () => {
    document.body.innerHTML = '<ytd-app><ytd-rich-grid-renderer id="grid">' + VIDEO_CARD + '</ytd-rich-grid-renderer></ytd-app>';
    startBlocker(on);

    document.getElementById('grid')!.insertAdjacentHTML('beforeend', PLAYABLES_SECTION + ORDINARY_SECTION);
    await flushObserver();

    expect(isHidden('playables-section')).toBe(true);
    expect(isHidden('ordinary-section')).toBe(false);
  });

  it('hides a shelf whose game cards render after the empty shelf was added', async () => {
    // Polymer adds the shelf first and fills in its items later.
    document.body.innerHTML = '<ytd-app><ytd-rich-grid-renderer id="grid"></ytd-rich-grid-renderer></ytd-app>';
    startBlocker(on);

    document.getElementById('grid')!.insertAdjacentHTML(
      'beforeend',
      '<ytd-rich-section-renderer id="late"><ytd-rich-shelf-renderer id="late-shelf"></ytd-rich-shelf-renderer></ytd-rich-section-renderer>',
    );
    await flushObserver();
    expect(isHidden('late')).toBe(false);

    document.getElementById('late-shelf')!.insertAdjacentHTML('beforeend', '<a href="/playables">View all</a>');
    await flushObserver();
    expect(isHidden('late')).toBe(true);
  });

  it('hides the sidebar entry and leaves the other entries', () => {
    document.body.innerHTML =
      '<ytd-guide-renderer>' +
      '<ytd-guide-entry-renderer id="home"><a href="/">Home</a></ytd-guide-entry-renderer>' +
      '<ytd-guide-entry-renderer id="playables"><a href="/playables" title="Playables">Playables</a></ytd-guide-entry-renderer>' +
      '<ytd-guide-entry-renderer id="gaming"><a href="/gaming">Gaming</a></ytd-guide-entry-renderer>' +
      '</ytd-guide-renderer>';
    startBlocker(on);

    expect(isHidden('playables')).toBe(true);
    expect(isHidden('home')).toBe(false);
    expect(isHidden('gaming')).toBe(false);
  });

  it('hides a playables shelf in search results', () => {
    document.body.innerHTML =
      '<ytd-section-list-renderer><ytd-item-section-renderer id="results">' +
      '<ytd-video-renderer id="result-video"><a href="/watch?v=1">Video</a></ytd-video-renderer>' +
      '<ytd-shelf-renderer id="playables-search"><a href="https://www.youtube.com/playables/abc">Game</a></ytd-shelf-renderer>' +
      '</ytd-item-section-renderer></ytd-section-list-renderer>';
    startBlocker(on);

    expect(isHidden('playables-search')).toBe(true);
    expect(isHidden('results')).toBe(false);
    expect(isHidden('result-video')).toBe(false);
  });

  it('does not hide anything when the setting is off', () => {
    mountHome();
    startBlocker(off);

    expect(document.querySelector('[data-sl-hidden]')).toBeNull();
    expect(isHidden('playables-section')).toBe(false);
  });

  it('shows the shelf again when the setting is turned off', () => {
    mountHome();
    startBlocker(on);
    expect(isHidden('playables-section')).toBe(true);

    updateBlocker(off);

    expect(isHidden('playables-section')).toBe(false);
    expect(document.getElementById('playables-section')!.style.display).not.toBe('none');
  });

  it('injects the CSS rule only when the setting is on', () => {
    mountHome();
    startBlocker(on);
    expect(document.getElementById('scrolllearn-blocker-styles')?.textContent ?? '').toContain('/playables');

    updateBlocker(off);
    expect(document.getElementById('scrolllearn-blocker-styles')?.textContent ?? '').not.toContain('/playables');
  });
});
