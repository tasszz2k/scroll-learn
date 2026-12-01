// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../src/common/types';

// Both modules import through the `@/` alias, which vitest does not resolve.
vi.mock('../src/content/messenger', () => ({ startMessengerTheme: vi.fn(), updateMessengerTheme: vi.fn() }));
vi.mock('../src/content/feedPause', () => ({
  FEED_PAUSE_QUIZ_SLOT_ID: 'sl-feed-pause-quiz',
  QUIZ_FEED_ID: 'sl-quiz-feed',
  QUIZ_FEED_LIST_ID: 'sl-quiz-feed-list',
  QUIZ_FEED_AVATAR_SVG: '<svg></svg>',
}));

function makeCard(id: string, front: string) {
  return {
    id, deckId: 'd1', deckName: 'DevOps', kind: 'text', front, back: 'apply',
    due: 0, intervalDays: 0, ease: 2.5, repetitions: 0, lapses: 0, createdAt: 0, updatedAt: 0,
  };
}
const card = makeCard('c1', 'What does kubectl apply do?');
const card2 = makeCard('c2', 'Which tool syncs Git to the cluster?');

type Card = ReturnType<typeof makeCard>;

let messageLog: Array<{ type: string; [key: string]: unknown }> = [];

function installChrome(settings: Settings, opts: { next?: Card | null; due?: Card[] } = {}) {
  const sent: string[] = [];
  messageLog = [];
  (globalThis as unknown as { chrome: unknown }).chrome = {
    runtime: {
      sendMessage: vi.fn(async (m: { type: string }) => {
        sent.push(m.type);
        messageLog.push(m);
        if (m.type === 'get_settings') return { ok: true, data: settings };
        if (m.type === 'get_stats') return { ok: true, data: {} };
        if (m.type === 'get_next_study_card') return { ok: true, data: opts.next ?? null };
        if (m.type === 'get_due_study_cards') return { ok: true, data: opts.due ?? [] };
        return { ok: true, data: null };
      }),
      onMessage: { addListener: vi.fn() },
    },
    storage: { onChanged: { addListener: vi.fn() }, local: { get: vi.fn(async () => ({})), set: vi.fn() } },
  };
  return sent;
}

function addPanelSlot(): HTMLElement {
  const panel = document.createElement('div');
  panel.id = 'sl-feed-pause-panel';
  const slot = document.createElement('div');
  slot.id = 'sl-feed-pause-quiz';
  panel.append(slot);
  document.documentElement.appendChild(panel);
  return slot;
}

function addQuizFeed(): HTMLElement {
  const feed = document.createElement('div');
  feed.id = 'sl-quiz-feed';
  const list = document.createElement('div');
  list.id = 'sl-quiz-feed-list';
  feed.append(list);
  document.documentElement.appendChild(feed);
  return list;
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

async function loadContentScript() {
  await import('../src/content/content');
  await tick();
}

describe('feed pause panel quiz', () => {
  beforeEach(() => {
    vi.resetModules();
    document.getElementById('sl-feed-pause-panel')?.remove();
    document.getElementById('sl-quiz-feed')?.remove();
    Object.defineProperty(window, 'location', { value: new URL('https://www.facebook.com/'), writable: true });
  });

  it('renders a card into the panel slot', async () => {
    const sent = installChrome(DEFAULT_SETTINGS, { next: card });
    const slot = addPanelSlot();
    await loadContentScript();
    expect(sent).toContain('get_next_study_card');
    expect(slot.querySelector('.scrolllearn-quiz-embedded')).not.toBeNull();
    expect(slot.textContent).toContain('kubectl apply');
  });

  it('still renders when in-feed quizzes are off for Facebook', async () => {
    const settings: Settings = {
      ...DEFAULT_SETTINGS,
      domainSettings: { ...DEFAULT_SETTINGS.domainSettings, 'facebook.com': { enabled: false } },
    };
    installChrome(settings, { next: card });
    const slot = addPanelSlot();
    await loadContentScript();
    expect(slot.querySelector('.scrolllearn-quiz-embedded')).not.toBeNull();
  });

  it('shows a note when no card is due', async () => {
    installChrome(DEFAULT_SETTINGS, { next: null });
    const slot = addPanelSlot();
    await loadContentScript();
    expect(slot.textContent).toContain('No cards due');
  });

  it('drops the quiz when the panel goes away', async () => {
    installChrome(DEFAULT_SETTINGS, { next: card });
    const slot = addPanelSlot();
    await loadContentScript();
    slot.parentElement?.remove();
    await tick(0);
    expect(document.getElementById('scrolllearn-quiz-root')).toBeNull();
  });
});

describe('feed pause quiz feed', () => {
  beforeEach(() => {
    vi.resetModules();
    document.getElementById('sl-feed-pause-panel')?.remove();
    document.getElementById('sl-quiz-feed')?.remove();
    Object.defineProperty(window, 'location', { value: new URL('https://www.facebook.com/'), writable: true });
    // jsdom does not implement element scrolling.
    HTMLElement.prototype.scrollTo = function () {};
  });

  // The send button stays disabled until typing, so submit with Enter.
  function answer(post: Element, text: string) {
    const input = post.querySelector<HTMLInputElement>('.sl-qf-composer-input')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  it('renders every due card as a Facebook-style post with a comment box, plus an end post', async () => {
    const sent = installChrome(DEFAULT_SETTINGS, { due: [card, card2] });
    const list = addQuizFeed();
    await loadContentScript();
    expect(sent).toContain('get_due_study_cards');
    const posts = list.querySelectorAll('.sl-qf-card');
    expect(posts).toHaveLength(2);
    for (const post of posts) {
      expect(post.querySelector('.sl-qf-head .sl-qf-menu-btn')).not.toBeNull();
      expect(post.querySelector('.sl-qf-bgpost')?.textContent).toBeTruthy();
      expect(post.querySelector('.sl-qf-actions-bar')).not.toBeNull();
      expect(post.querySelector('.sl-qf-composer-input')).not.toBeNull();
      expect(post.querySelector('.sl-qf-send')).not.toBeNull();
    }
    expect(list.querySelector('.sl-qf-end')?.textContent).toContain("You're all caught up");
  });

  it('shows MCQ as poll options and cloze blanks in the background post', async () => {
    const mcq = { ...makeCard('m1', 'Pick the GitOps tool'), kind: 'mcq-single', options: ['Helm', 'ArgoCD', 'Kustomize'], correct: 1 };
    const cloze = { ...makeCard('z1', 'Run {{kubectl}} apply -f {{deploy.yaml}}'), kind: 'cloze', back: 'kubectl, deploy.yaml' };
    installChrome(DEFAULT_SETTINGS, { due: [mcq, cloze] as Card[] });
    const list = addQuizFeed();
    await loadContentScript();
    const [mcqPost, clozePost] = Array.from(list.querySelectorAll('.sl-qf-card'));
    expect(mcqPost.querySelectorAll('.sl-qf-option')).toHaveLength(3);
    expect(mcqPost.querySelector<HTMLElement>('.sl-qf-composer')!.hidden).toBe(true);
    expect(clozePost.querySelector('.sl-qf-bgpost')?.textContent).toBe('Run _____ apply -f _____');
    expect(clozePost.querySelector<HTMLInputElement>('.sl-qf-composer-input')!.placeholder).toContain('2 blanks');
  });

  it('answers a single-choice post with one tap, like a poll vote', async () => {
    const mcq = { ...makeCard('m1', 'Pick the GitOps tool'), kind: 'mcq-single', options: ['Helm', 'ArgoCD', 'Kustomize'], correct: 1 };
    installChrome(DEFAULT_SETTINGS, { due: [mcq] as Card[] });
    const list = addQuizFeed();
    await loadContentScript();
    const post = list.querySelector('.sl-qf-card')!;
    Array.from(post.querySelectorAll<HTMLButtonElement>('.sl-qf-option')).find(o => o.textContent === 'ArgoCD')!.click();
    await tick();
    expect(post.classList.contains('sl-qf-correct')).toBe(true);
    expect(messageLog).toContainEqual(expect.objectContaining({ type: 'card_answered', cardId: 'm1', grade: 3 }));
  });

  it('grades a correct answer once and leaves the other posts answerable', async () => {
    installChrome(DEFAULT_SETTINGS, { due: [card, card2] });
    const list = addQuizFeed();
    await loadContentScript();
    const [first, second] = Array.from(list.querySelectorAll('.sl-qf-card'));
    answer(first, 'apply');
    await tick();
    expect(first.classList.contains('sl-qf-correct')).toBe(true);
    expect(first.querySelector('.sl-qf-comments')?.textContent).toContain('apply');
    expect(first.querySelector('.sl-qf-result')?.textContent).toBe('Correct');
    expect(messageLog.filter(m => m.type === 'card_answered')).toEqual([
      expect.objectContaining({ cardId: 'c1', grade: 3 }),
    ]);
    expect(second.querySelector<HTMLInputElement>('.sl-qf-composer-input')!.disabled).toBe(false);
  });

  it('asks to retype a wrong text answer before the post is done', async () => {
    installChrome(DEFAULT_SETTINGS, { due: [card] });
    const list = addQuizFeed();
    await loadContentScript();
    const post = list.querySelector('.sl-qf-card')!;
    answer(post, 'create');
    await tick();
    expect(post.classList.contains('sl-qf-retry')).toBe(true);
    expect(post.classList.contains('sl-qf-done')).toBe(false);
    answer(post, 'APPLY');
    await tick();
    expect(post.classList.contains('sl-qf-wrong')).toBe(true);
    // Only the first attempt is graded.
    expect(messageLog.filter(m => m.type === 'card_answered')).toHaveLength(1);
  });

  it('skips a post from its footer', async () => {
    installChrome({ ...DEFAULT_SETTINGS, allowSkip: true }, { due: [card, card2] });
    const list = addQuizFeed();
    await loadContentScript();
    const first = list.querySelector('.sl-qf-card')!;
    const skip = Array.from(first.querySelectorAll<HTMLButtonElement>('.sl-qf-action')).find(b => b.textContent === 'Skip')!;
    skip.click();
    await tick();
    expect(first.classList.contains('sl-qf-skipped')).toBe(true);
    expect(messageLog).toContainEqual(expect.objectContaining({ type: 'skip_card', cardId: 'c1' }));
  });

  it('gives neighbouring posts different avatar colors', async () => {
    const cards = Array.from({ length: 12 }, (_, i) => makeCard(`card-${i}`, `Question ${i}`));
    installChrome(DEFAULT_SETTINGS, { due: cards });
    const list = addQuizFeed();
    await loadContentScript();
    const colors = Array.from(list.querySelectorAll<HTMLElement>('.sl-qf-card > .sl-qf-head .sl-qf-avatar')).map(a => a.style.background);
    expect(colors).toHaveLength(12);
    expect(colors.every(Boolean)).toBe(true);
    for (let i = 1; i < colors.length; i++) expect(colors[i]).not.toBe(colors[i - 1]);
    expect(new Set(colors).size).toBeGreaterThan(1);
  });

  it('shows only the end post when nothing is due', async () => {
    installChrome(DEFAULT_SETTINGS, { due: [] });
    const list = addQuizFeed();
    await loadContentScript();
    expect(list.querySelectorAll('.sl-qf-card')).toHaveLength(0);
    expect(list.textContent).toContain('No cards are due right now');
  });
});
