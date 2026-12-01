import { describe, it, expect } from 'vitest';

import { isFacebookFeedRoute } from '../src/common/feedRoute';

describe('isFacebookFeedRoute', () => {
  it('matches the home feed on every Facebook host form', () => {
    for (const host of ['www.facebook.com', 'facebook.com', 'm.facebook.com', 'web.facebook.com', 'WWW.FACEBOOK.COM']) {
      expect(isFacebookFeedRoute(host, '/')).toBe(true);
      expect(isFacebookFeedRoute(host, '/home.php')).toBe(true);
    }
  });

  it('ignores the query string (Most recent, Feeds)', () => {
    // location.pathname never includes the query, so these are the same path.
    const mostRecent = new URL('https://www.facebook.com/?sk=h_chr');
    const feeds = new URL('https://www.facebook.com/?filter=all&sk=h_chr');
    expect(isFacebookFeedRoute(mostRecent.hostname, mostRecent.pathname)).toBe(true);
    expect(isFacebookFeedRoute(feeds.hostname, feeds.pathname)).toBe(true);
  });

  it('treats an empty pathname as the root', () => {
    expect(isFacebookFeedRoute('www.facebook.com', '')).toBe(true);
  });

  it('does not match other Facebook pages', () => {
    const paths = [
      '/search/top/?q=helm',
      '/search/posts',
      '/watch',
      '/watch/?v=1',
      '/reel/123',
      '/groups/feed/',
      '/groups/123',
      '/marketplace/',
      '/marketplace/messages',
      '/messages/t/1',
      '/events/',
      '/notifications',
      '/zuck',
      '/somepage',
      '/zuck/posts/123',
      '/permalink.php',
      '/story.php',
      '/stories/123',
      '/home.php/extra',
      '/home',
    ];
    for (const p of paths) {
      expect(isFacebookFeedRoute('www.facebook.com', p), p).toBe(false);
    }
  });

  it('does not match other hosts', () => {
    expect(isFacebookFeedRoute('www.instagram.com', '/')).toBe(false);
    expect(isFacebookFeedRoute('www.youtube.com', '/')).toBe(false);
    expect(isFacebookFeedRoute('evilfacebook.com', '/')).toBe(false);
    expect(isFacebookFeedRoute('www.messenger.com', '/')).toBe(false);
  });
});
