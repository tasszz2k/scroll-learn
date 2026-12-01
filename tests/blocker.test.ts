// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.facebook.com/"}

import { describe, it, expect, afterEach } from 'vitest';
import {
  getBlockerHealth,
  getBlockerSample,
  ingestNetworkSponsored,
  startBlocker,
  stopBlocker,
  updateBlocker,
} from '../src/content/blocker';
import { DEFAULT_SETTINGS, type Settings } from '../src/common/types';
import { SPRITE, feedHtml, fixture } from './helpers/fbFeed';

const settings: Settings = {
  ...DEFAULT_SETTINGS,
  hideByKeyword: true,
  blockedKeywords: ['kubectl'],
};

// Facebook's current layout renders many portal/script siblings directly in
// <body>, which trips the blocker's "parent has 8+ children = feed level"
// heuristic for anything appended to body.
function seedFacebookBody() {
  document.body.innerHTML = '';
  for (let i = 0; i < 10; i++) document.body.appendChild(document.createElement('div'));
}

function flushObserver() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function isHidden(el: Element) {
  return el.hasAttribute('data-sl-hidden') || (el as HTMLElement).style.display === 'none';
}

describe('blocker on Facebook', () => {
  afterEach(() => {
    stopBlocker();
    document.body.innerHTML = '';
  });

  it('still hides a body-level post that matches a blocked keyword', async () => {
    seedFacebookBody();
    startBlocker(settings);

    const post = document.createElement('div');
    post.textContent = 'Some post about kubectl rollout restart in production';
    document.body.appendChild(post);
    await flushObserver();

    expect(isHidden(post)).toBe(true);
  });

  it('never hides a container that holds the page main column', async () => {
    seedFacebookBody();
    startBlocker(settings);

    const page = document.createElement('div');
    page.innerHTML = '<div role="main"><div>Some post about kubectl rollout restart</div></div>';
    document.body.appendChild(page);
    await flushObserver();

    expect(isHidden(page)).toBe(false);
    expect(document.querySelector('[data-sl-hidden]')).toBeNull();
  });

  it('never hides the ScrollLearn quiz overlay even if its text matches a filter', async () => {
    seedFacebookBody();
    startBlocker(settings);

    const blocker = document.createElement('div');
    blocker.id = 'scrolllearn-scroll-blocker';
    document.body.appendChild(blocker);

    const quiz = document.createElement('div');
    quiz.id = 'scrolllearn-quiz-root';
    quiz.innerHTML =
      '<div role="dialog" aria-labelledby="ss-question">' +
      '<div id="ss-question">Which kubectl command rolls back a Deployment?</div>' +
      '</div>';
    document.body.appendChild(quiz);
    await flushObserver();

    expect(isHidden(quiz)).toBe(false);
    expect(isHidden(blocker)).toBe(false);
  });
});

// Right-rail ad card as rendered by Facebook desktop (Nov 2026). Tracking
// query strings and atomic CSS classes are trimmed; nesting, attributes, and
// the aria-labelledby ids (which point at nodes not present in the DOM) are
// kept verbatim because the detectors depend on them.
function rightRailAdCard(advertiser: string, href: string, title: string, domain: string, ids: [string, string, string]) {
  const [cardId, labelId, menuLabelId] = ids;
  return (
    '<div><div><div data-visualcompletion="ignore-dynamic"><div class="x1n2onr6"><div class="x1n2onr6">' +
    `<a attributionsrc="_blank" href="${href}" rel="nofollow" role="link" tabindex="0" target="rhcad3">` +
    `<div class="html-div"><div class="html-div"><div id="${cardId}"><span aria-labelledby="${labelId}">` +
    '<div class="x6s0dn4 x78zum5"><div class="xamitd3"><img alt="" aria-hidden="true" src="https://scontent.example/ad.jpg"></div>' +
    '<div class="x1g0dm76"><div class="x78zum5 xdt5ytf">' +
    `<div class="xu06os2"><span dir="auto"><span>${title}</span></span></div>` +
    `<div class="xu06os2"><span dir="auto"><span><div class="x1kyqaxf">${domain}</div></span></span></div>` +
    '</div></div></div></span></div></div></div>' +
    '<div role="none" data-visualcompletion="ignore" style="inset: 0px;"></div></a>' +
    '<div class="x6s0dn4"><div class="x1qvwoe0">' +
    `<span aria-labelledby="${menuLabelId}"><div aria-expanded="false" aria-haspopup="menu" ` +
    `aria-label="Open menu for ${advertiser} sponsored content" role="button" tabindex="0">` +
    '<svg viewBox="0 0 20 20" aria-hidden="true"></svg><div role="none" data-visualcompletion="ignore"></div>' +
    '</div></span></div></div>' +
    '</div></div></div></div></div>'
  );
}

const RIGHT_RAIL_AD_CARDS =
  rightRailAdCard('ElevenLabs', 'https://elevenlabs.io/v4?utm_source=facebook', 'Introducing Eleven v4', 'elevenlabs.io', ['_r_3ng_', '_r_3nf_', '_r_6g3_']) +
  rightRailAdCard('VietnamWorks.com', 'https://www.vietnamworks.com/job?utm_source=facebook', 'VietnamWorks.com', 'vietnamworks.com', ['_r_3nk_', '_r_3nj_', '_r_6g8_']);

function rightRailSponsoredSection(cards: string) {
  return (
    '<div class="x1y1aw1k" id="rr-sponsored"><!--$--><div class="x6ikm8r x10wlt62"><div><div data-visualcompletion="ignore-late-mutation"><div class="">' +
    '<div class="x1n2onr6 x1uc6qws xyen2ro"><div><div><div><div class="x78zum5 xdt5ytf"><div class="xu06os2 x1ok221b">' +
    '<span dir="auto"><div><div><h3 class="html-h3"><span><span style="-webkit-box-orient:vertical;-webkit-line-clamp:2;display:-webkit-box">' +
    'Sponsored<!-- -->\u200B</span></span></h3></div>' +
    '<div><div><div>&nbsp;</div><div><div></div></div></div></div></div></span>' +
    '</div></div></div></div></div></div>' +
    `<div class="xwib8y2 x1y1aw1k" id="rr-ad-list">${cards}</div><div class="x14nfmen"></div>` +
    '</div></div></div></div><!--/$--></div>'
  );
}

function rightRailPage(cards: string) {
  return (
    '<div role="main"><div role="feed"><div role="article" id="friend-post">Friend shared a photo</div></div></div>' +
    '<div role="complementary"><div id="rr-column">' +
    rightRailSponsoredSection(cards) +
    '<div id="rr-contacts"><h3>Contacts</h3><span>Alice</span></div>' +
    '</div></div>'
  );
}

describe('blocker on Facebook right rail', () => {
  afterEach(() => {
    stopBlocker();
    document.body.innerHTML = '';
  });

  it('hides the right-rail Sponsored section without hiding sibling rail sections', async () => {
    seedFacebookBody();
    startBlocker({ ...DEFAULT_SETTINGS, hideFacebookSponsored: true });

    const page = document.createElement('div');
    page.innerHTML = rightRailPage(RIGHT_RAIL_AD_CARDS);
    document.body.appendChild(page);
    await flushObserver();

    expect(isHidden(document.getElementById('rr-sponsored')!)).toBe(true);
    expect(isHidden(document.getElementById('rr-column')!)).toBe(false);
    expect(isHidden(document.getElementById('rr-contacts')!)).toBe(false);
    expect(isHidden(document.getElementById('friend-post')!)).toBe(false);
  });

  it('waits for ad cards when the Sponsored heading streams in first', async () => {
    seedFacebookBody();
    startBlocker({ ...DEFAULT_SETTINGS, hideFacebookSponsored: true });

    const page = document.createElement('div');
    page.innerHTML = rightRailPage('');
    document.body.appendChild(page);
    await flushObserver();

    const section = document.getElementById('rr-sponsored')!;
    expect(isHidden(section)).toBe(false);

    const list = document.getElementById('rr-ad-list')!;
    const card = document.createElement('div');
    card.innerHTML = RIGHT_RAIL_AD_CARDS;
    list.appendChild(card);
    await flushObserver();

    expect(isHidden(section)).toBe(true);
    expect(isHidden(document.getElementById('rr-contacts')!)).toBe(false);
  });
});

function hiddenAncestor(id: string): Element | null {
  return document.getElementById(id)!.closest('[data-sl-hidden]');
}

function mountFeed(html: string) {
  const page = document.createElement('div');
  page.innerHTML = html;
  document.body.appendChild(page);
}

// Network-learned advertisers live in module state, so the case that relies
// on their absence runs before the case that ingests them.
describe('blocker on the Facebook feed', () => {
  afterEach(() => {
    stopBlocker();
    document.body.innerHTML = '';
  });

  it('hides SVG-label ads as whole feed units on the first observer pass', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(
      SPRITE +
        feedHtml(
          fixture('fb-feed-organic.html'),
          fixture('fb-feed-ad-svg.html'),
          fixture('fb-feed-ad-comment.html'),
          fixture('fb-feed-organic.html').replace('organic-unit', 'organic-unit-2'),
        ),
    );
    await flushObserver();

    expect(hiddenAncestor('ad-svg-unit')?.id).toBe('wrap-1');
    expect(hiddenAncestor('ad-comment-unit')?.id).toBe('wrap-2');
    expect(hiddenAncestor('ad-comment-footer')?.id).toBe('wrap-2');
    expect(hiddenAncestor('organic-unit')).toBeNull();
    expect(hiddenAncestor('organic-unit-2')).toBeNull();
    expect(hiddenAncestor('feed-list')).toBeNull();
    expect(document.getElementById('wrap-1')!.getAttribute('data-sl-ad-signals')).toContain('svgSymbolLabel');

    const health = getBlockerHealth();
    expect(health.adsHidden).toBeGreaterThanOrEqual(2);
    expect(health.signalCounts.svgSymbolLabel).toBeGreaterThanOrEqual(1);
  });

  it('hides an ad once its label symbol arrives after the post', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    await flushObserver();
    expect(hiddenAncestor('ad-svg-unit')).toBeNull();

    mountFeed(SPRITE);
    await flushObserver();
    expect(hiddenAncestor('ad-svg-unit')?.id).toBe('wrap-1');
    expect(hiddenAncestor('organic-unit')).toBeNull();
  });

  it('hides an ad that streamed in alone once the next post reveals the feed level', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(SPRITE + feedHtml(fixture('fb-feed-ad-svg.html')));
    await flushObserver();
    expect(hiddenAncestor('ad-svg-unit')).toBeNull();

    const next = document.createElement('div');
    next.className = 'post-wrap';
    next.innerHTML = fixture('fb-feed-organic.html');
    document.getElementById('feed-list')!.appendChild(next);
    await flushObserver();

    expect(hiddenAncestor('ad-svg-unit')?.id).toBe('wrap-0');
    expect(hiddenAncestor('organic-unit')).toBeNull();
  });

  it('does not treat an organic article as a stranger post', async () => {
    seedFacebookBody();
    startBlocker({ ...DEFAULT_SETTINGS, hideFacebookStrangers: true });
    const organic = fixture('fb-feed-organic.html');
    mountFeed(
      '<div role="feed">' +
        `<div role="article" aria-posinset="1" id="art-1">${organic}</div>` +
        `<div role="article" aria-posinset="2" id="art-2">${organic.replace('organic-unit', 'organic-unit-2')}</div>` +
        '</div>',
    );
    await flushObserver();

    expect(isHidden(document.getElementById('art-1')!)).toBe(false);
    expect(isHidden(document.getElementById('art-2')!)).toBe(false);
  });

  it('puts a debug copy bar with the ad score on visible posts only', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(
      feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html'), fixture('fb-feed-ad-comment.html')),
    );
    await flushObserver();
    updateBlocker({ ...DEFAULT_SETTINGS, blockerDebugCopyButtons: true });

    const barOf = (id: string) => document.getElementById(id)!.querySelector(':scope > [data-sl-copy-bar]');
    expect(barOf('wrap-1')?.textContent).toContain('ad score 2/3: noPermalinkLabel');
    expect(barOf('wrap-0')?.textContent).toContain('ad score 0/3');
    expect(isHidden(document.getElementById('wrap-2')!)).toBe(true);
    expect(barOf('wrap-2')).toBeNull();

    updateBlocker(DEFAULT_SETTINGS);
    expect(document.querySelector('[data-sl-copy-bar]')).toBeNull();
  });

  it('exports a sanitized sample of a feed unit', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    await flushObserver();

    const sample = getBlockerSample();
    expect(sample).toContain('profile_name');
    expect(sample).not.toContain('AZ_T');
  });

  it('hides an ad whose advertiser was reported by the network tap', async () => {
    seedFacebookBody();
    startBlocker(DEFAULT_SETTINGS);
    mountFeed(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    await flushObserver();
    expect(hiddenAncestor('ad-svg-unit')).toBeNull();

    ingestNetworkSponsored(['Niềng Răng Hô Up Dental'], ['UzpfSTE6MjAwMA==']);
    await flushObserver();
    await flushObserver();

    expect(hiddenAncestor('ad-svg-unit')?.id).toBe('wrap-1');
    expect(document.getElementById('wrap-1')!.getAttribute('data-sl-ad-signals')).toContain('networkActor');
    expect(hiddenAncestor('organic-unit')).toBeNull();
    expect(getBlockerHealth().networkMatched).toBeGreaterThanOrEqual(1);
  });
});
