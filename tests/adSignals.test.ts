// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://www.facebook.com/"}

import { describe, it, expect, afterEach } from 'vitest';
import {
  AD_SIGNAL_CONFIG,
  findFeedUnit,
  hasSvgSymbolLabel,
  isAdScore,
  scoreFeedUnit,
} from '../src/content/adSignals';
import { SPRITE, feedHtml, fixture } from './helpers/fbFeed';

function mount(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.appendChild(root);
  return root;
}

function unitOf(id: string): Element {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  const unit = findFeedUnit(el);
  if (!unit) throw new Error(`no feed unit for #${id}`);
  return unit;
}

describe('findFeedUnit', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('stops at the post wrapper, not at the comment-preview article', () => {
    mount(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-comment.html')));
    const label = document.querySelector('#ad-comment-header use')!;
    const unit = findFeedUnit(label)!;
    expect(unit.id).toBe('wrap-1');
    expect(unit.contains(document.getElementById('ad-comment-preview'))).toBe(true);
    expect(findFeedUnit(document.getElementById('ad-comment-preview')!)).toBe(unit);
  });

  it('treats a shared post attachment as part of the outer post', () => {
    const shared =
      '<div id="shared-unit"><div><div data-ad-rendering-role="profile_name"><h4><a href="/sharer">Sharer</a></h4></div>' +
      '<div aria-haspopup="menu" role="button"></div></div>' +
      '<div id="attachment"><div data-ad-rendering-role="profile_name" id="inner-pn"><h4><a href="/original">Original</a></h4></div><span>Shared text</span></div></div>';
    mount(feedHtml(fixture('fb-feed-organic.html'), shared));
    expect(findFeedUnit(document.getElementById('inner-pn')!)!.id).toBe('wrap-1');
  });

  it('returns null when no sibling post marks the boundary yet', () => {
    mount(feedHtml(fixture('fb-feed-ad-svg.html')));
    expect(findFeedUnit(document.querySelector('#ad-svg-header use')!)).toBeNull();
  });

  // Profile and Page timelines (facebook.com/<page>) have no role="feed".
  // Their post header (cover, Follow, Message) has an author block and a
  // menu, so a walk past the post used to find it as a "sibling post" above
  // role="main" and return a wrapper holding the whole page.
  const timelinePost =
    '<div><div data-ad-rendering-role="profile_name" id="tl-pn"><h4><a href="/page">Page</a></h4></div>' +
    '<div aria-haspopup="menu" role="button"></div><span>Post body</span></div>';
  const pageChrome =
    '<div id="chrome"><div data-ad-rendering-role="profile_name"><h1>Page</h1></div>' +
    '<div aria-haspopup="menu" role="button"></div></div>';

  it('stops at a TimelineFeedUnit pagelet on profile and Page timelines', () => {
    mount(
      `<div id="app"><div role="main"><div><div data-pagelet="TimelineFeedUnit_0" id="tl-0">${timelinePost}</div></div></div></div>` +
      pageChrome,
    );
    expect(findFeedUnit(document.getElementById('tl-pn')!)!.id).toBe('tl-0');
  });

  it('never climbs past role="main"', () => {
    mount(`<div id="app"><div role="main"><div><div>${timelinePost}</div></div></div></div>${pageChrome}`);
    expect(findFeedUnit(document.getElementById('tl-pn')!)).toBeNull();
  });
});

describe('scoreFeedUnit', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('scores the SVG-label ad through the referenced symbol', () => {
    mount(SPRITE + feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    const score = scoreFeedUnit(unitOf('ad-svg-unit'));
    expect(isAdScore(score)).toBe(true);
    expect(score.signals).toContain('svgSymbolLabel');
  });

  it('keeps the ad shape below the threshold on its own when the symbol is missing', () => {
    mount(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    const score = scoreFeedUnit(unitOf('ad-svg-unit'));
    expect(score.signals).toEqual(['noPermalinkLabel']);
    expect(score.score).toBe(AD_SIGNAL_CONFIG.weights.noPermalinkLabel);
    expect(isAdScore(score)).toBe(false);
  });

  it('still reaches the threshold for the comment ad after losing the symbol signal', () => {
    mount(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-comment.html')));
    const score = scoreFeedUnit(unitOf('ad-comment-unit'));
    expect(score.signals).toEqual(['noPermalinkLabel', 'ctaButton']);
    expect(isAdScore(score)).toBe(true);
  });

  it('scores an organic post 0', () => {
    mount(SPRITE + feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    expect(scoreFeedUnit(unitOf('organic-unit'), { layout: true })).toEqual({ score: 0, signals: [] });
  });

  it('matches a network-reported advertiser by author name', () => {
    mount(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    const score = scoreFeedUnit(unitOf('ad-svg-unit'), { networkActors: new Set(['niềng răng hô up dental']) });
    expect(score.signals[0]).toBe('networkActor');
    expect(isAdScore(score)).toBe(true);
  });

  it('accepts a label followed by a separator but not a longer word', () => {
    mount(feedHtml(fixture('fb-feed-organic.html'), fixture('fb-feed-ad-svg.html')));
    const unit = unitOf('ad-svg-unit');
    const sprite = mount('<svg><symbol id="SvgWml2044"><text>Ad · </text></symbol></svg>');
    expect(hasSvgSymbolLabel(unit)).toBe(true);
    sprite.remove();
    mount('<svg><symbol id="SvgWml2044"><text>Adidas</text></symbol></svg>');
    expect(hasSvgSymbolLabel(unit)).toBe(false);
  });
});
