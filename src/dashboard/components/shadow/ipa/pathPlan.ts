import {
  DEFAULT_IPA_PLAN,
  type IpaPlanPace,
  type IpaPlanSettings,
  type IpaProgress,
  type IpaProgressEntry,
} from '../../../../common/types';
import { PATH, PATH_SECTIONS } from './pathOrder';
import { isMastered } from './useIpaProgress';

export const PLAN_MIN_MINUTES = 5;
export const PLAN_MAX_MINUTES = 120;

// Keep in step with isMastered in useIpaProgress.ts.
const LISTEN_TARGET = 10;
const LISTEN_MIN_ACC = 0.8;
const SPEAK_TARGET = 5;
const SPEAK_MIN_ACC = 0.6;

const LISTEN_SECONDS = 15;
const SPEAK_SECONDS = 25;

// These sounds cause the most errors for learners, so they get more time.
const HARD_SOUNDS = new Set(['θ', 'ð', 'ɪ', 'ʊ', 'æ', 'ɜː', 'l', 'r', 'ʒ']);
const HARD_FACTOR = 1.5;

export interface PaceModel {
  label: string;
  hint: string;
  // Multiplies the seconds spent on each answer.
  speed: number;
  // Expected share of correct answers while you practice.
  listenAcc: number;
  speakAcc: number;
  // Extra answers to cover bad days.
  listenBuffer: number;
  speakBuffer: number;
  // Minutes to watch the mouth video and read the spelling tab once.
  introMinutes: number;
}

export const PACE_MODELS: Record<IpaPlanPace, PaceModel> = {
  quick: {
    label: 'Quick',
    hint: 'You hear the difference fast.',
    speed: 0.8,
    listenAcc: 0.92,
    speakAcc: 0.8,
    listenBuffer: 1,
    speakBuffer: 0,
    introMinutes: 2,
  },
  average: {
    label: 'Average',
    hint: 'Most learners.',
    speed: 1,
    listenAcc: 0.88,
    speakAcc: 0.75,
    listenBuffer: 4,
    speakBuffer: 1,
    introMinutes: 5,
  },
  careful: {
    label: 'Careful',
    hint: 'You need more repeats.',
    speed: 1.3,
    listenAcc: 0.83,
    speakAcc: 0.68,
    listenBuffer: 6,
    speakBuffer: 3,
    introMinutes: 6,
  },
};

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function normalizePlan(raw: Partial<IpaPlanSettings> | undefined): IpaPlanSettings {
  const pace = raw?.pace && raw.pace in PACE_MODELS ? raw.pace : DEFAULT_IPA_PLAN.pace;
  const minutes = Number.isFinite(raw?.minutesPerDay) ? (raw?.minutesPerDay as number) : DEFAULT_IPA_PLAN.minutesPerDay;
  const days = Number.isFinite(raw?.daysPerWeek) ? (raw?.daysPerWeek as number) : DEFAULT_IPA_PLAN.daysPerWeek;
  return {
    minutesPerDay: clamp(Math.round(minutes), PLAN_MIN_MINUTES, PLAN_MAX_MINUTES),
    daysPerWeek: clamp(Math.round(days), 1, 7),
    pace,
    includeSpeaking: raw?.includeSpeaking ?? DEFAULT_IPA_PLAN.includeSpeaking,
  };
}

// Answers still needed so that (correct + acc * n) / (total + n) reaches the
// pass mark, given the share of right answers the learner will give.
function attemptsToPass(total: number, correct: number, minAcc: number, expectedAcc: number): number {
  const gap = minAcc * total - correct;
  if (gap <= 0) return 0;
  return Math.ceil(gap / (expectedAcc - minAcc));
}

export interface SoundWork {
  listenAttempts: number;
  speakAttempts: number;
  minutes: number;
}

export function soundWork(
  symbol: string,
  entry: IpaProgressEntry | undefined,
  plan: IpaPlanSettings,
): SoundWork {
  if (isMastered(entry)) return { listenAttempts: 0, speakAttempts: 0, minutes: 0 };
  const model = PACE_MODELS[plan.pace];
  const total = entry?.total ?? 0;
  const correct = entry?.correct ?? 0;
  const pt = entry?.productionTotal ?? 0;
  const pc = entry?.productionCorrect ?? 0;

  const listenDone = total >= LISTEN_TARGET && correct / total >= LISTEN_MIN_ACC;
  const listenAttempts = listenDone
    ? 0
    : Math.max(
        LISTEN_TARGET - total,
        attemptsToPass(total, correct, LISTEN_MIN_ACC, model.listenAcc),
        0,
      ) + model.listenBuffer;

  // Speaking is opt-in in the app, but a sound that has speaking tries must
  // still pass them, so only skip it when it was never started.
  const needsSpeaking = plan.includeSpeaking || pt > 0;
  const speakDone = pt >= SPEAK_TARGET && pc / pt >= SPEAK_MIN_ACC;
  const speakAttempts = !needsSpeaking || speakDone
    ? 0
    : Math.max(
        SPEAK_TARGET - pt,
        attemptsToPass(pt, pc, SPEAK_MIN_ACC, model.speakAcc),
        0,
      ) + model.speakBuffer;

  const seconds = (listenAttempts * LISTEN_SECONDS + speakAttempts * SPEAK_SECONDS) * model.speed;
  const intro = total + pt === 0 ? model.introMinutes : 0;
  const factor = HARD_SOUNDS.has(symbol) ? HARD_FACTOR : 1;
  return { listenAttempts, speakAttempts, minutes: (seconds / 60 + intro) * factor };
}

export interface SectionPlan {
  id: string;
  label: string;
  sounds: number;
  masteredSounds: number;
  remainingMinutes: number;
  totalMinutes: number;
}

export interface PathPlan {
  sounds: number;
  masteredSounds: number;
  remainingMinutes: number;
  totalMinutes: number;
  sections: SectionPlan[];
  // Days on which you practice, and the date of the last one.
  practiceDays: number;
  finishDate: Date;
  // Calendar days from today to the finish date.
  calendarDays: number;
}

export function practiceDaysFor(minutes: number, minutesPerDay: number): number {
  if (minutes <= 0) return 0;
  return Math.ceil(minutes / Math.max(1, minutesPerDay));
}

// Practice days come first in each week, then the rest days.
export function calendarOffset(practiceDays: number, daysPerWeek: number): number {
  if (practiceDays <= 1) return 0;
  const dpw = clamp(Math.round(daysPerWeek), 1, 7);
  const lastIndex = practiceDays - 1;
  return Math.floor(lastIndex / dpw) * 7 + (lastIndex % dpw);
}

// Practice days that fit in a calendar span, with the same week shape.
export function practiceDaysIn(calendarDays: number, daysPerWeek: number): number {
  const dpw = clamp(Math.round(daysPerWeek), 1, 7);
  return Math.floor(calendarDays / 7) * dpw + Math.min(calendarDays % 7, dpw);
}

export function minutesPerDayToFinishIn(
  remainingMinutes: number,
  calendarDays: number,
  daysPerWeek: number,
): number {
  const days = Math.max(1, practiceDaysIn(calendarDays, daysPerWeek));
  return Math.ceil(remainingMinutes / days);
}

export function planPath(progress: IpaProgress, planInput: IpaPlanSettings, today: Date): PathPlan {
  const plan = normalizePlan(planInput);
  const sections = new Map<string, SectionPlan>(
    PATH_SECTIONS.map((s) => [
      s.id,
      { id: s.id, label: s.label, sounds: 0, masteredSounds: 0, remainingMinutes: 0, totalMinutes: 0 },
    ]),
  );

  for (const node of PATH) {
    if (node.kind !== 'sound') continue;
    const sec = sections.get(node.section);
    if (!sec) continue;
    const work = soundWork(node.symbol, progress[node.symbol], plan);
    sec.sounds += 1;
    if (isMastered(progress[node.symbol])) sec.masteredSounds += 1;
    sec.remainingMinutes += work.minutes;
    sec.totalMinutes += soundWork(node.symbol, undefined, plan).minutes;
  }

  const list = [...sections.values()].map((s) => ({
    ...s,
    remainingMinutes: Math.ceil(s.remainingMinutes),
    totalMinutes: Math.ceil(s.totalMinutes),
  }));
  const remainingMinutes = list.reduce((sum, s) => sum + s.remainingMinutes, 0);
  const totalMinutes = list.reduce((sum, s) => sum + s.totalMinutes, 0);
  const practiceDays = practiceDaysFor(remainingMinutes, plan.minutesPerDay);
  const calendarDays = calendarOffset(practiceDays, plan.daysPerWeek);
  const finishDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + calendarDays);

  return {
    sounds: list.reduce((sum, s) => sum + s.sounds, 0),
    masteredSounds: list.reduce((sum, s) => sum + s.masteredSounds, 0),
    remainingMinutes,
    totalMinutes,
    sections: list,
    practiceDays,
    finishDate,
    calendarDays,
  };
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatSpan(calendarDays: number): string {
  if (calendarDays <= 0) return 'today';
  if (calendarDays === 1) return '1 day';
  if (calendarDays < 14) return `${calendarDays} days`;
  if (calendarDays < 70) return `${Math.round(calendarDays / 7)} weeks`;
  const months = Math.round(calendarDays / 30);
  return `${months} months`;
}
