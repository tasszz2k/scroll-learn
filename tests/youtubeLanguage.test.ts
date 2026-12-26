import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { getSettings, saveSettings, updateSettings } from '../src/common/storage';
import { DEFAULT_SETTINGS, DEFAULT_YT_CHANNEL_PATTERN, DEFAULT_YT_TITLE_PATTERN } from '../src/common/types';
import {
  cleanYtChannelRule,
  compileYtMatcher,
  isValidYtPattern,
  parseYtChannelInput,
  withChannelRule,
  ytChannelMatches,
  ytRuleLabel,
  type YtFilterSettings,
  type YtVideoInfo,
} from '../src/common/youtubeLanguage';

const ID_A = `UC${'a'.repeat(22)}`;
const ID_B = `UC${'b'.repeat(22)}`;

function decide(info: YtVideoInfo, settings: Partial<YtFilterSettings> = {}) {
  return compileYtMatcher({ ...DEFAULT_SETTINGS, ...settings }).decide(info);
}

interface Sample {
  surface: 'search' | 'related';
  lang: 'vi' | 'other';
  title: string; // As shown on the card, which YouTube may have translated
  channel: string;
  original?: string; // The uploader's title, when the card shows another one
}

// Labels come from reading the original title, never from the filter result.
const samples = JSON.parse(readFileSync('tests/fixtures/youtube-titles.json', 'utf8')) as Sample[];

// Titles or channels that really contain a matched letter. The allow list is
// the fix for these. Add an entry only for a real, understood mistake.
const knownFalsePositives = new Set([
  // Korean and Taiwanese videos whose title YouTube translated to Vietnamese.
  '하이푸디 HiFoodie',
  'Cate Food Travel 凱特食旅',
  // English titles with a Vietnamese word ("Ha Long Bay", "Tet" with accents).
  'Taylor Bell',
  'Doobydobap',
  // English title, Vietnamese channel name.
  'Mắc Ơi ',
  // French and Portuguese channel names with a circumflex.
  'Être Étudiant',
  'Isamara Amâncio',
]);

describe('quality on real titles', () => {
  const matcher = compileYtMatcher(DEFAULT_SETTINGS);
  const isHidden = (s: Sample) => matcher.decide({ title: s.title, channelName: s.channel }).hide;
  const pick = (lang: Sample['lang'], surface: Sample['surface']) =>
    samples.filter(s => s.lang === lang && s.surface === surface);

  it('has enough samples to mean something', () => {
    expect(pick('vi', 'related').length).toBeGreaterThanOrEqual(150);
    expect(pick('vi', 'search').length).toBeGreaterThanOrEqual(50);
    expect(samples.filter(s => s.lang === 'other').length).toBeGreaterThanOrEqual(150);
  });

  it.each(['related', 'search'] as const)('finds at least 93% of Vietnamese %s videos', surface => {
    const vi = pick('vi', surface);
    const missed = vi.filter(s => !isHidden(s)).map(s => `${s.title} | ${s.channel}`);
    const recall = 1 - missed.length / vi.length;
    expect(recall, `missed ${missed.length} of ${vi.length}:\n${missed.join('\n')}`).toBeGreaterThanOrEqual(0.93);
  });

  it('hides no other video outside the known false positives', () => {
    const wrong = samples.filter(s => s.lang === 'other' && isHidden(s) && !knownFalsePositives.has(s.channel));
    expect(wrong.map(s => `${s.title} | ${s.channel}`)).toEqual([]);
  });

  it('has no stale entry in the known false positives', () => {
    const hidden = new Set(samples.filter(s => s.lang === 'other' && isHidden(s)).map(s => s.channel));
    expect([...knownFalsePositives].filter(channel => !hidden.has(channel))).toEqual([]);
  });
});

describe('decision order', () => {
  const vietnamese = { title: 'Tin tức hôm nay', channelName: 'Kênh Một' };

  it('lets an allowed channel win over everything', () => {
    const rule = { name: 'Kênh Một' };
    expect(decide(vietnamese, { ytAllowedChannels: [rule], ytBlockedChannels: [rule] })).toEqual({
      hide: false,
      reason: 'allowed-channel',
      match: 'Kênh Một',
    });
  });

  it('reports a blocked channel before the patterns', () => {
    expect(decide(vietnamese, { ytBlockedChannels: [{ name: 'Kênh Một' }] }).reason).toBe('blocked-channel');
  });

  it('hides an English title from a blocked channel', () => {
    const info = { title: 'Best goals', channelName: 'Best Football' };
    expect(decide(info).hide).toBe(false);
    expect(decide(info, { ytBlockedChannels: [{ name: 'Best Football' }] }).hide).toBe(true);
  });

  it('reports the title, then the channel, then a keyword', () => {
    expect(decide(vietnamese)).toEqual({ hide: true, reason: 'title-pattern', match: 'ứ' });
    expect(decide({ title: 'Morning news vietsub', channelName: '60 Giây' })).toEqual({
      hide: true,
      reason: 'channel-pattern',
      match: 'â',
    });
    expect(decide({ title: 'Movie VietSub HD', channelName: 'Movies' })).toEqual({
      hide: true,
      reason: 'keyword',
      match: 'vietsub',
    });
    expect(decide({ title: 'Morning news' })).toEqual({ hide: false, reason: 'none' });
  });

  it('gives the same answer on repeated calls', () => {
    const matcher = compileYtMatcher(DEFAULT_SETTINGS);
    const answers = Array.from({ length: 4 }, () => matcher.decide({ title: 'phim hay ơ' }).hide);
    expect(answers).toEqual([true, true, true, true]);
  });
});

describe('text rules', () => {
  it('finds decomposed text', () => {
    const title = 'Hà Nội mưa'.normalize('NFD');
    expect(title).not.toBe(title.normalize('NFC'));
    expect(decide({ title })).toMatchObject({ hide: true, match: 'ộ' });
    expect(decide({ title: 'News', channelName: 'Giây'.normalize('NFD') }).reason).toBe('channel-pattern');
  });

  it('finds upper case letters', () => {
    expect(decide({ title: 'ĐIỂM TIN' }).match).toBe('Đ');
  });

  it('accepts a pattern written as decomposed text', () => {
    const ytTitlePattern = 'nhạc'.normalize('NFD');
    expect(decide({ title: 'Nhạc' }, { ytTitlePattern }).match).toBe('Nhạc');
  });

  it.each([
    'Crème brûlée: la recette du château, être prêt à Noël',
    'Pão de queijo: não é difícil, avó ensina você',
    'Vietnam travel vlog: Hanoi to Da Nang',
    'Señor, ¿qué pasó mañana?',
    'Über die Brücke',
  ])('keeps visible: %s', title => {
    expect(decide({ title })).toEqual({ hide: false, reason: 'none' });
  });

  it('matches keywords only as whole words', () => {
    const settings = { ytVietnameseKeywords: ['tin', 'phim hay'] };
    expect(decide({ title: 'Martin and tinder' }, settings).hide).toBe(false);
    expect(decide({ title: 'étin tiné' }, settings).hide).toBe(false);
    expect(decide({ title: 'tin2' }, settings).hide).toBe(false);
    expect(decide({ title: '[TIN] nong' }, settings).match).toBe('tin');
    expect(decide({ title: 'PHIM  HAY 2026' }, settings).match).toBe('phim hay');
  });

  it('does not use keywords on the channel name', () => {
    expect(decide({ title: 'Trailer', channelName: 'Phim Hay' }).hide).toBe(false);
  });

  it('treats regex characters in a keyword as text, and skips blank keywords', () => {
    const settings = { ytVietnameseKeywords: ['', '  ', 'c++ (vn)'] };
    expect(decide({ title: 'Anything at all' }, settings).hide).toBe(false);
    expect(decide({ title: 'Learn C++ (VN) now' }, settings).match).toBe('c++ (vn)');
  });
});

describe('patterns', () => {
  it('accepts the defaults', () => {
    expect(isValidYtPattern(DEFAULT_YT_TITLE_PATTERN)).toBe(true);
    expect(isValidYtPattern(DEFAULT_YT_CHANNEL_PATTERN)).toBe(true);
  });

  it.each(['', '   ', '[', '(', 'a*', '|', '^', 'x|'])('rejects %j', pattern => {
    expect(isValidYtPattern(pattern)).toBe(false);
  });

  it('falls back to the default when a stored pattern is invalid', () => {
    expect(decide({ title: 'Đêm' }, { ytTitlePattern: '[' }).reason).toBe('title-pattern');
    expect(decide({ title: 'News', channelName: 'Giây' }, { ytChannelPattern: '' }).reason).toBe('channel-pattern');
  });

  it('ignores a zero-width match', () => {
    expect(decide({ title: 'English title' }, { ytTitlePattern: '\\b' }).hide).toBe(false);
  });
});

describe('ytChannelMatches', () => {
  const info = (fields: Partial<YtVideoInfo>): YtVideoInfo => ({ title: '', ...fields });

  it('compares ids first and lets a conflict win over an equal name', () => {
    expect(ytChannelMatches({ id: ID_A, name: 'News' }, info({ channelId: ID_A, channelName: 'Renamed' }))).toBe(true);
    expect(ytChannelMatches({ id: ID_A, name: 'News' }, info({ channelId: ID_B, channelName: 'News' }))).toBe(false);
  });

  it('compares handles without case and percent-decoded', () => {
    const rule = { handle: '@CôBa', name: 'Cô Ba' };
    expect(ytChannelMatches(rule, info({ channelHandle: '@c%C3%B4ba' }))).toBe(true);
    expect(ytChannelMatches(rule, info({ channelHandle: '@CôBa'.normalize('NFD') }))).toBe(true);
    expect(ytChannelMatches(rule, info({ channelHandle: '@other', channelName: 'Cô Ba' }))).toBe(false);
  });

  it('survives a handle that is not valid percent encoding', () => {
    expect(ytChannelMatches({ handle: '@50%off' }, info({ channelHandle: '@50%off' }))).toBe(true);
  });

  it('falls back to the name when no stronger field is on both sides', () => {
    const rule = { id: ID_A, name: 'Cô Ba' };
    expect(ytChannelMatches(rule, info({ channelName: ' cô ba '.normalize('NFD') }))).toBe(true);
    expect(ytChannelMatches(rule, info({ channelHandle: '@coba', channelName: 'Cô Ba' }))).toBe(true);
    expect(ytChannelMatches({ id: ID_A }, info({ channelName: 'Cô Ba' }))).toBe(false);
    expect(ytChannelMatches({}, info({ channelName: '' }))).toBe(false);
  });

  it('gives the same result through the compiled lists', () => {
    const settings = { ytBlockedChannels: [{ id: ID_A, name: 'News' }, { id: ID_B, name: 'News' }] };
    const news = { title: 'x', channelName: 'News' };
    expect(decide({ ...news, channelId: ID_B }, settings).hide).toBe(true);
    expect(decide({ ...news, channelId: `UC${'c'.repeat(22)}` }, settings).hide).toBe(false);
    expect(decide(news, settings).hide).toBe(true);
  });
});

describe('parseYtChannelInput', () => {
  it.each([
    [ID_A, { id: ID_A }],
    ['@SomeOne', { handle: '@SomeOne' }],
    ['@C%C3%B4Ba', { handle: '@CôBa' }],
    ['/@C%C3%B4Ba', { handle: '@CôBa' }],
    ['https://www.youtube.com/@CôBa/videos?view=0', { handle: '@CôBa' }],
    ['m.youtube.com/@someone', { handle: '@someone' }],
    [`https://youtube.com/channel/${ID_A}/about`, { id: ID_A }],
    ['  Báo Nhân Dân ', { name: 'Báo Nhân Dân' }],
    ['AC/DC', { name: 'AC/DC' }],
  ])('reads %s', (raw, expected) => {
    expect(parseYtChannelInput(raw)).toEqual(expected);
  });

  it.each([
    '',
    '   ',
    'https://www.youtube.com/',
    'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/channel/nope',
    'https://www.youtube.com/c/Custom',
    'https://example.com/@someone',
    'https://notyoutube.com/@someone',
    'youtu.be/abc',
  ])('rejects %j', raw => {
    expect(parseYtChannelInput(raw)).toBeNull();
  });
});

describe('channel rules', () => {
  const empty = { ytBlockedChannels: [], ytAllowedChannels: [] };

  it('labels a rule with the most readable field', () => {
    expect(ytRuleLabel({ id: ID_A, handle: '@a', name: 'A' })).toBe('A');
    expect(ytRuleLabel({ id: ID_A, handle: '@a' })).toBe('@a');
    expect(ytRuleLabel({ id: ID_A })).toBe(ID_A);
  });

  it('cleans fields and rejects a rule without any', () => {
    expect(cleanYtChannelRule({ id: ' ', handle: '/@C%C3%B4Ba', name: ' Cô Ba ' })).toEqual({
      handle: '@CôBa',
      name: 'Cô Ba',
    });
    expect(cleanYtChannelRule({ id: '', handle: '@', name: '  ' })).toBeNull();
    expect(cleanYtChannelRule({ name: 5 } as unknown as { name: string })).toBeNull();
  });

  it('moves a channel between the lists and out of both', () => {
    const blocked = withChannelRule(empty, { name: 'News' }, 'blocked');
    expect(blocked).toEqual({ ytBlockedChannels: [{ name: 'News' }], ytAllowedChannels: [] });
    const allowed = withChannelRule(blocked, { name: 'NEWS ' }, 'allowed');
    expect(allowed).toEqual({ ytBlockedChannels: [], ytAllowedChannels: [{ name: 'NEWS' }] });
    expect(withChannelRule(allowed, { name: 'news' }, 'none')).toEqual(empty);
  });

  it('does not change its input', () => {
    const lists = { ytBlockedChannels: [{ name: 'News' }], ytAllowedChannels: [{ name: 'Other' }] };
    const before = structuredClone(lists);
    withChannelRule(lists, { id: ID_A, name: 'News' }, 'allowed');
    expect(lists).toEqual(before);
  });

  it('keeps known fields when the same channel is set again', () => {
    const named = withChannelRule(empty, { name: 'News' }, 'blocked');
    const full = withChannelRule(named, { id: ID_A, handle: '@news', name: 'News' }, 'blocked');
    expect(full.ytBlockedChannels).toEqual([{ id: ID_A, handle: '@news', name: 'News' }]);
    expect(withChannelRule(full, { name: 'News' }, 'allowed').ytAllowedChannels).toEqual(full.ytBlockedChannels);
  });

  it('keeps another channel with the same name but a different id', () => {
    const lists = withChannelRule(empty, { id: ID_A, name: 'News' }, 'blocked');
    const next = withChannelRule(lists, { id: ID_B, name: 'News' }, 'blocked');
    expect(next.ytBlockedChannels.map(r => r.id)).toEqual([ID_A, ID_B]);
  });

  it('stays name-only when the name fits two different channels', () => {
    const lists = { ...empty, ytBlockedChannels: [{ id: ID_A, name: 'News' }, { id: ID_B, name: 'News' }] };
    expect(withChannelRule(lists, { name: 'News' }, 'allowed')).toEqual({
      ytBlockedChannels: [],
      ytAllowedChannels: [{ name: 'News' }],
    });
  });

  it('ignores an empty channel', () => {
    expect(withChannelRule(empty, {}, 'blocked')).toBe(empty);
  });
});

describe('storage updates', () => {
  beforeEach(() => {
    const store: Record<string, unknown> = {};
    (globalThis as unknown as { chrome: unknown }).chrome = {
      storage: {
        local: {
          get: async (key: string) => (key in store ? { [key]: structuredClone(store[key]) } : {}),
          set: async (entries: Record<string, unknown>) => {
            // A slow write makes overlapping read-modify-writes visible.
            await new Promise(resolve => setTimeout(resolve, 2));
            Object.assign(store, structuredClone(entries));
          },
        },
      },
    };
  });

  const block = (name: string) => updateSettings(current => withChannelRule(current, { name }, 'blocked'));

  it('is off by default', async () => {
    const settings = await getSettings();
    expect(settings.ytEnglishOnly).toBe(false);
    expect(settings.ytWatchCover).toBe(true);
    expect(settings.ytBlockedChannels).toEqual([]);
  });

  it('keeps both of two quick clicks, and a settings save between them', async () => {
    await Promise.all([block('One'), saveSettings({ keywordHits: { a: 1 } }), block('Two')]);
    const settings = await getSettings();
    expect(settings.ytBlockedChannels).toEqual([{ name: 'One' }, { name: 'Two' }]);
    expect(settings.keywordHits).toEqual({ a: 1 });
  });

  it('keeps working after a failed update', async () => {
    await expect(
      updateSettings(() => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect((await block('One')).ytBlockedChannels).toEqual([{ name: 'One' }]);
  });
});
