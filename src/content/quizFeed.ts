/**
 * Quiz feed for the feed pause "Quiz feed" style.
 *
 * Every due card becomes a post laid out like a Facebook post: header with
 * avatar and "..." menu, the question as a colored background text post,
 * an action bar, comments for feedback, and a comment box for the answer.
 * It follows the in-feed quiz rules: the injected grader decides the grade,
 * MCQ options are shuffled per post, and a wrong text/cloze/audio answer must
 * be retyped exactly before the post is done. Each card is graded once.
 */

import type { Card, Settings } from '../common/types';
import { renderBackExtraHTML } from '../common/markdown';
import { speak } from '../common/speak';
import { playAnswerSound } from '../common/answerSound';
import { QUIZ_FEED_AVATAR_SVG } from './feedPause';

type Grade = 0 | 1 | 2 | 3;
type Answer = string | number | number[];
type PostState = 'correct' | 'wrong' | 'skipped';

export interface QuizFeedDeps {
  getSettings: () => Settings;
  grade: (card: Card, answer: Answer) => Grade;
  answerDisplay: (card: Card) => string;
  // Must return escaped HTML.
  diffHTML: (userAnswer: string, correctAnswer: string) => string;
  clozeAnswers: (back: string) => string[];
  confirmDelete: () => Promise<boolean>;
}

const KIND_LABEL: Record<Card['kind'], string> = {
  'mcq-single': 'Multiple choice',
  'mcq-multi': 'Multiple answers',
  'text': 'Type the answer',
  'cloze': 'Fill in the blank',
  'audio': 'Listen and type',
};

// One theme per post: avatar color plus a matching background-post look.
interface PostTheme { avatar: string; bg: string; text: string }
const POST_THEMES: PostTheme[] = [
  { avatar: '#1877F2', bg: 'linear-gradient(135deg, #E7F3FF, #D3E6FF)', text: '#0B4FB3' },
  { avatar: '#9360F7', bg: 'linear-gradient(135deg, #F3ECFF, #E4D8FF)', text: '#6A3FD1' },
  { avatar: '#31A24C', bg: 'linear-gradient(135deg, #E8F7EC, #D1EFD9)', text: '#1E6B34' },
  { avatar: '#F02849', bg: 'linear-gradient(135deg, #FFEBEE, #FFD5DC)', text: '#B0122F' },
  { avatar: '#E8A200', bg: 'linear-gradient(135deg, #FFF7DE, #FFEBB3)', text: '#8A5A00' },
  { avatar: '#0FA5A0', bg: 'linear-gradient(135deg, #E2F8F7, #C8EFEC)', text: '#0B6E6A' },
  { avatar: '#F5533D', bg: 'linear-gradient(135deg, #FFEFEA, #FFDACF)', text: '#B5361F' },
  { avatar: '#E4405F', bg: 'linear-gradient(135deg, #FDEAF0, #F9D2E0)', text: '#A8204A' },
  { avatar: '#5B7083', bg: 'linear-gradient(135deg, #F0F3F7, #DFE6EE)', text: '#3B4A57' },
  { avatar: '#0A7CFF', bg: 'linear-gradient(135deg, #E6F2FF, #CCE3FF)', text: '#0659C4' },
];

// Facebook only uses the big background style for short posts.
const BACKGROUND_POST_MAX_CHARS = 150;

const ICON = {
  globe: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M1.5 8h13M8 1.5c2 2 2 11 0 13M8 1.5c-2 2-2 11 0 13" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>',
  verified: '<svg viewBox="0 0 16 16" aria-label="Verified"><circle cx="8" cy="8" r="7" fill="#1877F2"/><path d="M4.8 8.2l2.1 2.1 4.3-4.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  dots: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4" cy="10" r="1.8" fill="currentColor"/><circle cx="10" cy="10" r="1.8" fill="currentColor"/><circle cx="16" cy="10" r="1.8" fill="currentColor"/></svg>',
  comment: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3c4.1 0 7 2.7 7 6s-2.9 6-7 6c-.8 0-1.6-.1-2.3-.3L4 16.5l.9-3.1C3.7 12.3 3 10.8 3 9c0-3.3 2.9-6 7-6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  skip: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M11 4l6 6-6 6v-3.5c-4 0-6.5 1.2-8 4 .5-4.6 3-8 8-8.5V4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  send: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 10L17 3l-3.6 14-4.2-5.2L2.5 10z M9.2 11.8L17 3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
  person: '<svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="12" r="6" fill="currentColor"/><path d="M5 28c1.5-6 6-9 11-9s9.5 3 11 9z" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#31A24C"/><path d="M4.6 8.3l2.2 2.2 4.6-4.7" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#E41E3F"/><path d="M5.2 5.2l5.6 5.6M10.8 5.2l-5.6 5.6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
  skipped: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#8A8D91"/><path d="M5 8h6" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

function hashString(text: string): number {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h;
}

// Stable per card, so a card keeps its look across reloads. Neighbours are
// bumped to the next theme so two posts in a row never look the same.
function postThemes(cards: Card[]): PostTheme[] {
  const out: PostTheme[] = [];
  for (const card of cards) {
    let idx = hashString(card.id) % POST_THEMES.length;
    if (out.length > 0 && POST_THEMES[idx] === out[out.length - 1]) idx = (idx + 1) % POST_THEMES.length;
    out.push(POST_THEMES[idx]);
  }
  return out;
}

function escapeHTML(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] as string
  ));
}

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function iconButton(className: string, icon: string, label: string, showLabel = false): HTMLButtonElement {
  const btn = el('button', className);
  btn.type = 'button';
  btn.setAttribute('aria-label', label);
  btn.innerHTML = icon;
  if (showLabel) btn.append(el('span', '', label));
  return btn;
}

function avatar(color: string, small = false): HTMLElement {
  const node = el('div', small ? 'sl-qf-avatar sl-qf-avatar-sm' : 'sl-qf-avatar');
  node.innerHTML = QUIZ_FEED_AVATAR_SVG;
  node.style.background = color;
  return node;
}

function buildHead(name: string, meta: string, color: string, verified: boolean): HTMLElement {
  const head = el('div', 'sl-qf-head');
  const who = el('div', 'sl-qf-who');
  const nameRow = el('div', 'sl-qf-name', name);
  if (verified) nameRow.insertAdjacentHTML('beforeend', `<span class="sl-qf-verified">${ICON.verified}</span>`);
  const metaRow = el('div', 'sl-qf-meta', meta);
  metaRow.insertAdjacentHTML('beforeend', ` · <span class="sl-qf-globe">${ICON.globe}</span>`);
  who.append(nameRow, metaRow);
  head.append(avatar(color), who);
  return head;
}

function buildEndPost(total: number): HTMLElement {
  const post = el('div', 'sl-qf-post sl-qf-end');
  post.append(
    buildHead("You're all caught up", 'ScrollLearn', '#1877F2', true),
    el('p', 'sl-qf-text', total > 0 ? 'No more due cards. Nice work.' : 'No cards are due right now. Come back later.'),
  );
  return post;
}

function buildPost(card: Card, theme: PostTheme, deps: QuizFeedDeps): HTMLElement {
  const deckName = card.deckName || 'ScrollLearn';
  const post = el('div', 'sl-qf-post sl-qf-card');
  post.dataset.cardId = card.id;

  // Header with the "..." menu (Skip / Edit / Delete), top right like Facebook.
  const head = buildHead(deckName, `Due now · ${KIND_LABEL[card.kind]}`, theme.avatar, true);
  const menuWrap = el('div', 'sl-qf-menu-wrap');
  const menuBtn = iconButton('sl-qf-menu-btn', ICON.dots, 'Card actions');
  menuBtn.setAttribute('aria-haspopup', 'menu');
  const menu = el('div', 'sl-qf-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  menuWrap.append(menuBtn, menu);
  head.append(menuWrap);
  post.append(head);

  // The question: a colored background post when short, plain text when long.
  const isCloze = card.kind === 'cloze';
  const blankCount = isCloze ? (card.front.match(/\{\{[^}]+\}\}/g) ?? []).length : 0;
  const questionText = isCloze ? card.front.replace(/\{\{[^}]+\}\}/g, '_____') : card.front;
  if (questionText.length <= BACKGROUND_POST_MAX_CHARS) {
    const box = el('div', 'sl-qf-bgpost', questionText);
    box.style.background = theme.bg;
    box.style.color = theme.text;
    post.append(box);
  } else {
    post.append(el('p', 'sl-qf-question', questionText));
  }

  if (card.kind === 'audio' && card.mediaUrl) {
    const audio = el('audio', 'sl-qf-audio');
    audio.controls = true;
    audio.src = card.mediaUrl;
    post.append(audio);
  }

  // MCQ: poll-style options inside the post.
  const options: HTMLButtonElement[] = [];
  const isMcq = card.kind === 'mcq-single' || card.kind === 'mcq-multi';
  let voteBtn: HTMLButtonElement | null = null;
  if (isMcq) {
    const multi = card.kind === 'mcq-multi';
    const poll = el('div', 'sl-qf-options');
    poll.setAttribute('role', multi ? 'group' : 'radiogroup');
    for (const idx of shuffle((card.options ?? []).map((_, i) => i))) {
      const option = el('button', 'sl-qf-option', card.options?.[idx] ?? '');
      option.type = 'button';
      option.dataset.index = String(idx);
      option.setAttribute('role', multi ? 'checkbox' : 'radio');
      option.setAttribute('aria-checked', 'false');
      options.push(option);
      poll.append(option);
    }
    post.append(poll);
    if (multi) {
      voteBtn = el('button', 'sl-qf-vote', 'Submit');
      voteBtn.type = 'button';
      post.append(voteBtn);
    }
  }

  // Action bar: Answer focuses the comment box, Skip snoozes the card. The
  // result badge on the right plays the role of the reaction summary.
  const actions = el('div', 'sl-qf-actions-bar');
  const left = el('div', 'sl-qf-actions-left');
  const answerBtn = iconButton('sl-qf-action', ICON.comment, 'Answer', true);
  left.append(answerBtn);
  const settings = deps.getSettings();
  let skipBtn: HTMLButtonElement | null = null;
  if (settings.allowSkip) {
    skipBtn = iconButton('sl-qf-action', ICON.skip, 'Skip', true);
    left.append(skipBtn);
  }
  const result = el('div', 'sl-qf-result');
  actions.append(left, result);
  post.append(actions);

  // Comments: your answer, then the deck's reply with the result.
  const comments = el('div', 'sl-qf-comments');
  comments.hidden = true;
  post.append(comments);

  // Comment box for typed answers.
  const composer = el('div', 'sl-qf-composer');
  const input = el('input', 'sl-qf-composer-input');
  input.type = 'text';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('aria-label', 'Your answer');
  input.placeholder = isCloze && blankCount > 1
    ? `Fill ${blankCount} blanks, separated by commas...`
    : 'Write your answer...';
  const sendBtn = iconButton('sl-qf-send', ICON.send, 'Submit answer');
  sendBtn.disabled = true;
  const field = el('div', 'sl-qf-composer-field');
  field.append(input, sendBtn);
  const me = el('div', 'sl-qf-me');
  me.innerHTML = ICON.person;
  composer.append(me, field);
  const hint = el('div', 'sl-qf-hint');
  hint.hidden = true;
  if (isMcq) {
    composer.hidden = true;
    answerBtn.hidden = true;
  }
  post.append(composer, hint);

  let firstTouchAt = 0;
  let retry = false;
  let done = false;
  const touch = () => { if (!firstTouchAt) firstTouchAt = Date.now(); };
  post.addEventListener('focusin', touch);
  post.addEventListener('pointerdown', touch);

  const expectedParts = isCloze ? deps.clozeAnswers(card.back) : [card.back];
  const expectedText = expectedParts.join(', ');
  const typedParts = () => (isCloze && blankCount > 1
    ? input.value.split(',').map((s) => s.trim())
    : [input.value.trim()]);

  function showHint(text: string) {
    hint.textContent = text;
    hint.hidden = false;
  }

  function setComments(userText: string, replyHTML: string, kind: 'ok' | 'bad' | 'info') {
    comments.replaceChildren();
    if (userText) {
      const mine = el('div', 'sl-qf-comment');
      const meSmall = el('div', 'sl-qf-me sl-qf-me-sm');
      meSmall.innerHTML = ICON.person;
      const bubble = el('div', 'sl-qf-bubble');
      bubble.append(el('div', 'sl-qf-bubble-name', 'You'), el('div', 'sl-qf-bubble-text', userText));
      mine.append(meSmall, bubble);
      comments.append(mine);
    }
    const reply = el('div', userText ? 'sl-qf-comment sl-qf-reply' : 'sl-qf-comment');
    const bubble = el('div', `sl-qf-bubble sl-qf-bubble-${kind}`);
    const name = el('div', 'sl-qf-bubble-name', deckName);
    name.append(el('span', 'sl-qf-author', 'Author'));
    const text = el('div', 'sl-qf-bubble-text');
    text.innerHTML = replyHTML;
    bubble.append(name, text);
    reply.append(avatar(theme.avatar, true), bubble);
    comments.append(reply);
    comments.hidden = false;
  }

  function appendBackExtra() {
    if (!card.backExtra?.trim()) return;
    const rendered = renderBackExtraHTML(card.backExtra);
    const text = comments.querySelector('.sl-qf-reply .sl-qf-bubble-text, .sl-qf-comment:last-child .sl-qf-bubble-text');
    if (rendered && text) text.insertAdjacentHTML('beforeend', `<div class="sl-qf-extra">${rendered}</div>`);
  }

  function finish(state: PostState) {
    done = true;
    post.classList.remove('sl-qf-retry');
    post.classList.add('sl-qf-done', `sl-qf-${state}`);
    input.disabled = true;
    for (const option of options) option.disabled = true;
    composer.hidden = true;
    hint.hidden = true;
    if (voteBtn) voteBtn.hidden = true;
    answerBtn.hidden = true;
    if (skipBtn) skipBtn.hidden = true;
    const label = state === 'correct' ? 'Correct' : state === 'wrong' ? 'Wrong' : 'Skipped';
    const icon = state === 'correct' ? ICON.check : state === 'wrong' ? ICON.cross : ICON.skipped;
    result.innerHTML = `${icon}<span>${label}</span>`;
  }

  function shake() {
    post.classList.remove('sl-qf-shake');
    void post.offsetWidth;
    post.classList.add('sl-qf-shake');
    setTimeout(() => post.classList.remove('sl-qf-shake'), 500);
  }

  function markOptions() {
    for (const option of options) {
      const idx = Number(option.dataset.index);
      const isCorrect = card.kind === 'mcq-single' ? idx === card.correct : (card.correct as number[]).includes(idx);
      if (isCorrect) option.classList.add('correct');
      else if (option.classList.contains('selected')) option.classList.add('incorrect');
    }
  }

  function record(grade: Grade) {
    chrome.runtime.sendMessage({
      type: 'card_answered',
      cardId: card.id,
      grade,
      responseTimeMs: firstTouchAt ? Date.now() - firstTouchAt : 5000,
    }).catch(() => undefined);
  }

  function answerMcq() {
    if (done) return;
    const picked = options.filter((o) => o.classList.contains('selected'));
    if (picked.length === 0) {
      showHint(card.kind === 'mcq-multi' ? 'Pick at least one answer.' : 'Pick an answer.');
      return;
    }
    const answer: Answer = card.kind === 'mcq-single'
      ? Number(picked[0].dataset.index)
      : picked.map((o) => Number(o.dataset.index));
    const grade = deps.grade(card, answer);
    record(grade);
    playAnswerSound(grade >= 2, deps.getSettings().answerSounds);
    markOptions();
    const display = deps.answerDisplay(card);
    const mine = picked.map((o) => o.textContent ?? '').join(', ');
    if (grade >= 2) {
      if (deps.getSettings().autoSpeakAnswer) speak(display);
      setComments(mine, `${grade === 3 ? 'Perfect!' : 'Good job!'} The answer: <strong>${escapeHTML(display)}</strong>`, 'ok');
      appendBackExtra();
      finish('correct');
    } else {
      setComments(mine, `Not quite. The answer: <strong>${escapeHTML(display)}</strong>`, 'bad');
      appendBackExtra();
      finish('wrong');
    }
  }

  function checkRetry() {
    const parts = typedParts();
    const ok = parts.length === expectedParts.length
      && parts.every((part, i) => part.toLowerCase() === (expectedParts[i] ?? '').toLowerCase());
    playAnswerSound(ok, deps.getSettings().answerSounds);
    if (!ok) {
      shake();
      setComments(input.value.trim(), `Not quite. Compare:<div class="sl-qf-diff">${deps.diffHTML(parts.join(', '), expectedText)}</div>`, 'bad');
      return;
    }
    if (deps.getSettings().autoSpeakAnswer) speak(expectedText);
    setComments(input.value.trim(), 'Correct. Keep scrolling.', 'ok');
    appendBackExtra();
    finish('wrong');
  }

  function answerTyped() {
    if (done) return;
    hint.hidden = true;
    const raw = input.value.trim();
    if (!raw) {
      showHint('Write your answer first.');
      return;
    }
    if (retry) {
      checkRetry();
      return;
    }
    const parts = typedParts();
    if (isCloze && (parts.length !== Math.max(1, blankCount) || parts.some((p) => !p))) {
      showHint(`Fill all ${blankCount} blanks, separated by commas.`);
      return;
    }
    const grade = deps.grade(card, isCloze ? parts.join('|') : raw);
    record(grade);
    playAnswerSound(grade >= 2, deps.getSettings().answerSounds);
    const display = deps.answerDisplay(card);
    if (grade >= 2) {
      if (deps.getSettings().autoSpeakAnswer) speak(display);
      setComments(raw, `${grade === 3 ? 'Perfect!' : 'Good job!'} The answer: <strong>${escapeHTML(display)}</strong>`, 'ok');
      appendBackExtra();
      finish('correct');
      return;
    }
    // Wrong: retype the correct answer before moving on.
    retry = true;
    post.classList.add('sl-qf-retry');
    shake();
    setComments(raw, `<div class="sl-qf-diff">${deps.diffHTML(parts.join(', '), expectedText)}</div><div class="sl-qf-reply-hint">Type the correct answer to continue.</div>`, 'bad');
    input.value = '';
    input.placeholder = 'Type the correct answer...';
    sendBtn.disabled = true;
    input.focus({ preventScroll: true });
  }

  // Wiring.
  for (const option of options) {
    option.addEventListener('click', () => {
      if (option.disabled) return;
      hint.hidden = true;
      if (card.kind === 'mcq-single') {
        for (const other of options) other.classList.remove('selected');
        option.classList.add('selected');
        answerMcq();
        return;
      }
      option.classList.toggle('selected');
      option.setAttribute('aria-checked', String(option.classList.contains('selected')));
    });
  }
  voteBtn?.addEventListener('click', answerMcq);
  input.addEventListener('input', () => { sendBtn.disabled = !input.value.trim(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      answerTyped();
    }
  });
  sendBtn.addEventListener('click', answerTyped);
  answerBtn.addEventListener('click', () => input.focus({ preventScroll: true }));

  const skip = () => {
    if (done) return;
    chrome.runtime.sendMessage({ type: 'skip_card', cardId: card.id, snoozeMinutes: 10 }).catch(() => undefined);
    setComments('', 'Skipped. This card comes back later.', 'info');
    finish('skipped');
  };
  skipBtn?.addEventListener('click', skip);

  const closeMenu = () => { menu.hidden = true; };
  const addMenuItem = (label: string, onClick: () => void) => {
    const item = el('button', 'sl-qf-menu-item', label);
    item.type = 'button';
    item.setAttribute('role', 'menuitem');
    item.addEventListener('click', () => { closeMenu(); onClick(); });
    menu.append(item);
  };
  if (settings.allowSkip) addMenuItem('Skip this card', skip);
  addMenuItem('Edit card', () => {
    void chrome.storage.local.set({ editCardId: card.id, editDeckId: card.deckId })
      .then(() => chrome.runtime.sendMessage({ type: 'open_dashboard' }))
      .catch(() => undefined);
  });
  addMenuItem('Delete card', () => {
    void deps.confirmDelete().then(async (confirmed) => {
      if (!confirmed) return;
      try {
        await chrome.runtime.sendMessage({ type: 'delete_card', cardId: card.id });
        post.remove();
      } catch {
        showHint('Could not delete this card. Reload the page to try again.');
      }
    });
  });
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = menu.hidden;
    menu.hidden = !opening;
    if (opening) document.addEventListener('click', closeMenu, { once: true });
  });

  return post;
}

export function createQuizFeed(deps: QuizFeedDeps) {
  let activeList: HTMLElement | null = null;

  async function start(list: HTMLElement) {
    activeList = list;
    let cards: Card[] = [];
    try {
      const response = await chrome.runtime.sendMessage({
        type: 'get_due_study_cards',
        deckId: deps.getSettings().activeDeckId ?? undefined,
        limit: 50,
      });
      if (response?.ok && Array.isArray(response.data)) cards = response.data as Card[];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.toLowerCase().includes('extension context invalidated')) {
        console.error('[ScrollLearn] Failed to load quiz feed:', error);
      }
    }
    if (activeList !== list) return;
    const themes = postThemes(cards);
    list.replaceChildren(
      ...cards.map((card, i) => buildPost(card, themes[i], deps)),
      buildEndPost(cards.length),
    );
  }

  function stop() {
    activeList = null;
  }

  return { start, stop };
}
