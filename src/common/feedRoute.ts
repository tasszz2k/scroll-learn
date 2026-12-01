// Which pages count as the Facebook home feed for the feed time limit.
//
// Only the home feed is limited: the path must be exactly `/` or `/home.php`.
// The query string is ignored, so "Most recent" (`/?sk=h_chr`) and "Feeds"
// (`/?filter=all&sk=h_chr`) count too. Search, groups, profiles, single posts,
// Messenger and every other path stay open while the feed is paused.

import { isFacebookHost } from './messengerRoute';

const FEED_PATH_RE = /^\/(home\.php)?$/;

export function isFacebookFeedRoute(host: string, pathname: string): boolean {
  // normalizeHost only strips www. and m.; web.facebook.com is the same site.
  const h = (host || '').toLowerCase().replace(/^web\./, '');
  return isFacebookHost(h) && FEED_PATH_RE.test(pathname || '/');
}
