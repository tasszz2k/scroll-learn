// Theme CSS for the Messenger look (src/content/messenger/).
//
// It lives in the service worker, not in the content script: the content
// script must be one self-contained file, because a lazy import() fetches a
// chrome-extension:// URL from the page, and pages that send a
// Connection-Allowlist header (YouTube does) report or block that fetch. The
// worker is not loaded per page, so the ~215 KB Zalo string costs nothing on
// Facebook, YouTube or Instagram tabs. Service workers cannot use import(),
// so the imports are static.

import type { MessengerThemeId } from '../common/types';
import zaloCss from '../content/messenger/themes/zalo.css?inline';
import cliCss from '../content/messenger/themes/cli.css?inline';

const THEME_CSS: Record<Exclude<MessengerThemeId, 'default'>, string> = {
  zalo: zaloCss,
  cli: cliCss,
};

export function getMessengerThemeCss(theme: Exclude<MessengerThemeId, 'default'>): string | null {
  return THEME_CSS[theme] ?? null;
}
