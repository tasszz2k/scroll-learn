// Decides whether a YouTube video looks Vietnamese, from its title and channel
// only. Pure: no chrome API and no DOM, so the content script, the Settings
// test box and the unit tests all run the same rules.

import {
  DEFAULT_YT_CHANNEL_PATTERN,
  DEFAULT_YT_TITLE_PATTERN,
  type Settings,
  type YtChannelList,
  type YtChannelRule,
} from './types';

export interface YtVideoInfo {
  title: string;
  channelName?: string;
  channelId?: string;
  channelHandle?: string;
}

export type YtReason =
  | 'allowed-channel'
  | 'blocked-channel'
  | 'title-pattern'
  | 'channel-pattern'
  | 'keyword'
  | 'none';

export interface YtDecision {
  hide: boolean;
  reason: YtReason;
  match?: string; // Matched character, keyword or channel label
}

export interface YtMatcher {
  decide(info: YtVideoInfo): YtDecision;
}

export type YtFilterSettings = Pick<
  Settings,
  'ytTitlePattern' | 'ytChannelPattern' | 'ytVietnameseKeywords' | 'ytBlockedChannels' | 'ytAllowedChannels'
>;

type YtChannelLists = Pick<Settings, 'ytBlockedChannels' | 'ytAllowedChannels'>;

const CHANNEL_ID = /^UC[\w-]{22}$/;

// Never add g or y: they make exec() keep lastIndex between calls, so a shared
// compiled regex would skip matches on every second card.
const PATTERN_FLAGS = 'iu';

function nfc(text: string | undefined): string {
  return text ? text.normalize('NFC') : '';
}

// Hrefs carry the encoded form ("/@C%C3%B4Ba"), the visible page the decoded one.
function decodePercent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function cleanName(name: string | undefined): string {
  return nfc(name).trim();
}

function cleanHandle(handle: string | undefined): string {
  const bare = nfc(decodePercent((handle ?? '').trim())).replace(/^\/?@?/, '');
  return bare ? `@${bare}` : '';
}

function cleanId(id: string | undefined): string {
  return (id ?? '').trim();
}

const nameKey = (name: string | undefined) => cleanName(name).toLowerCase();
const handleKey = (handle: string | undefined) => cleanHandle(handle).toLowerCase();

function compilePattern(pattern: string): RegExp | null {
  if (typeof pattern !== 'string' || pattern.trim() === '') return null;
  try {
    // The input is NFC, so a pattern typed or pasted as decomposed text must
    // be NFC too, or its bare combining marks would never match.
    const re = new RegExp(pattern.normalize('NFC'), PATTERN_FLAGS);
    return re.test('') ? null : re;
  } catch {
    return null;
  }
}

export function isValidYtPattern(pattern: string): boolean {
  return compilePattern(pattern) !== null;
}

// A zero-width match (for example from "\b") says nothing about the text, and
// it would hide almost every video.
function firstMatch(re: RegExp, text: string): string | undefined {
  return text ? re.exec(text)?.[0] || undefined : undefined;
}

const keywordKey = (text: string) => nfc(text).trim().replace(/\s+/g, ' ').toLowerCase();

function compileKeywords(keywords: string[]): (title: string) => string | undefined {
  const byKey = new Map<string, string>();
  for (const keyword of keywords) {
    const key = keywordKey(keyword);
    if (key && !byKey.has(key)) byKey.set(key, keyword.trim());
  }
  if (byKey.size === 0) return () => undefined;

  const body = [...byKey.keys()]
    .map(key => key.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&').replace(/ /g, '\\s+'))
    .join('|');
  // \b knows only ASCII letters, so it would see a word end before an accent.
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, PATTERN_FLAGS);
  return title => {
    const hit = firstMatch(re, title);
    return hit && (byKey.get(keywordKey(hit)) ?? hit);
  };
}

// The strongest identity both sides know decides. A name is not unique, so it
// must never overrule two different ids or handles.
export function ytChannelMatches(rule: YtChannelRule, info: YtVideoInfo): boolean {
  const ruleId = cleanId(rule.id);
  const infoId = cleanId(info.channelId);
  if (ruleId && infoId) return ruleId === infoId;

  const ruleHandle = handleKey(rule.handle);
  const infoHandle = handleKey(info.channelHandle);
  if (ruleHandle && infoHandle) return ruleHandle === infoHandle;

  const ruleName = nameKey(rule.name);
  return ruleName !== '' && ruleName === nameKey(info.channelName);
}

// Lookup tables instead of a loop, so a long channel list costs the same per
// card as a short one. A table only proposes rules; ytChannelMatches decides.
function compileChannelList(rules: YtChannelRule[]): (info: YtVideoInfo) => YtChannelRule | undefined {
  if (rules.length === 0) return () => undefined;
  const byKey = new Map<string, YtChannelRule[]>();
  const add = (key: string, rule: YtChannelRule) => {
    const list = byKey.get(key);
    if (list) list.push(rule);
    else byKey.set(key, [rule]);
  };
  for (const rule of rules) {
    const id = cleanId(rule.id);
    const handle = handleKey(rule.handle);
    const name = nameKey(rule.name);
    if (id) add(`i:${id}`, rule);
    if (handle) add(`h:${handle}`, rule);
    if (name) add(`n:${name}`, rule);
  }
  return info => {
    const keys = [
      info.channelId && `i:${cleanId(info.channelId)}`,
      info.channelHandle && `h:${handleKey(info.channelHandle)}`,
      info.channelName && `n:${nameKey(info.channelName)}`,
    ];
    for (const key of keys) {
      const rule = key && byKey.get(key)?.find(candidate => ytChannelMatches(candidate, info));
      if (rule) return rule;
    }
    return undefined;
  };
}

export function compileYtMatcher(settings: YtFilterSettings): YtMatcher {
  const titleRe = compilePattern(settings.ytTitlePattern) ?? new RegExp(DEFAULT_YT_TITLE_PATTERN, PATTERN_FLAGS);
  const channelRe =
    compilePattern(settings.ytChannelPattern) ?? new RegExp(DEFAULT_YT_CHANNEL_PATTERN, PATTERN_FLAGS);
  const findKeyword = compileKeywords(settings.ytVietnameseKeywords);
  const findAllowed = compileChannelList(settings.ytAllowedChannels);
  const findBlocked = compileChannelList(settings.ytBlockedChannels);

  return {
    decide(info) {
      const allowed = findAllowed(info);
      if (allowed) return { hide: false, reason: 'allowed-channel', match: ytRuleLabel(allowed) };
      const blocked = findBlocked(info);
      if (blocked) return { hide: true, reason: 'blocked-channel', match: ytRuleLabel(blocked) };

      const title = nfc(info.title);
      const titleHit = firstMatch(titleRe, title);
      if (titleHit) return { hide: true, reason: 'title-pattern', match: titleHit };
      const channelHit = firstMatch(channelRe, nfc(info.channelName));
      if (channelHit) return { hide: true, reason: 'channel-pattern', match: channelHit };

      // Title only. A keyword in a channel name would hide every video of that
      // channel, and the channel lists already do that on purpose and exactly.
      const keyword = findKeyword(title);
      if (keyword) return { hide: true, reason: 'keyword', match: keyword };
      return { hide: false, reason: 'none' };
    },
  };
}

// Trims and decodes the fields and drops empty ones. Null when nothing is left
// to identify a channel. Accepts unknown field types, because the background
// calls it on message payloads.
export function cleanYtChannelRule(rule: YtChannelRule): YtChannelRule | null {
  const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
  const id = cleanId(text(rule?.id));
  const handle = cleanHandle(text(rule?.handle));
  const name = cleanName(text(rule?.name));
  if (!id && !handle && !name) return null;
  return { ...(id && { id }), ...(handle && { handle }), ...(name && { name }) };
}

function parseChannelPath(path: string): YtChannelRule | null {
  const [first = '', second = ''] = path.split('/').filter(Boolean);
  if (first.startsWith('@') && first.length > 1) return cleanYtChannelRule({ handle: first });
  if (first === 'channel' && CHANNEL_ID.test(second)) return { id: second };
  // Old /c/ and /user/ links hold neither a handle nor the shown name, so a
  // rule made from one would silently never match.
  return null;
}

export function parseYtChannelInput(raw: string): YtChannelRule | null {
  const text = raw.trim();
  if (!text) return null;
  if (CHANNEL_ID.test(text)) return { id: text };
  if (/^@[^\s/?#]+$/.test(text)) return cleanYtChannelRule({ handle: text });
  if (/^\/(@|channel\/)/.test(text)) return parseChannelPath(text.split(/[?#]/)[0]);

  const hasScheme = /^https?:\/\//i.test(text);
  if (hasScheme || /^([\w-]+\.)*(youtube\.com|youtu\.be)(\/|$)/i.test(text)) {
    try {
      const url = new URL(hasScheme ? text : `https://${text}`);
      return /(^|\.)youtube\.com$/.test(url.hostname) ? parseChannelPath(url.pathname) : null;
    } catch {
      return null;
    }
  }
  return cleanYtChannelRule({ name: text });
}

export function ytRuleLabel(rule: YtChannelRule): string {
  return rule.name || rule.handle || rule.id || '';
}

function areDifferentChannels(a: YtChannelRule, b: YtChannelRule): boolean {
  if (a.id && b.id) return a.id !== b.id;
  return Boolean(a.handle && b.handle) && handleKey(a.handle) !== handleKey(b.handle);
}

function asInfo(rule: YtChannelRule): YtVideoInfo {
  return { title: '', channelId: rule.id, channelHandle: rule.handle, channelName: rule.name };
}

export function withChannelRule(
  lists: YtChannelLists,
  channel: YtChannelRule,
  list: YtChannelList,
): YtChannelLists {
  const clean = cleanYtChannelRule(channel);
  if (!clean) return lists;

  const info = asInfo(clean);
  const isSame = (rule: YtChannelRule) => ytChannelMatches(rule, info);
  const known = [...lists.ytBlockedChannels, ...lists.ytAllowedChannels].filter(isSame);
  // A name-only channel can match rules of two different channels that share
  // the name. Taking the id of one of them would drop the other, so the new
  // rule then stays name-only and still covers both.
  const ambiguous = known.some(a => known.some(b => areDifferentChannels(a, b)));
  const merged: YtChannelRule = ambiguous ? clean : Object.assign({}, ...known, clean);

  const blocked = lists.ytBlockedChannels.filter(rule => !isSame(rule));
  const allowed = lists.ytAllowedChannels.filter(rule => !isSame(rule));
  return {
    ytBlockedChannels: list === 'blocked' ? [...blocked, merged] : blocked,
    ytAllowedChannels: list === 'allowed' ? [...allowed, merged] : allowed,
  };
}
