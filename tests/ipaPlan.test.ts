import { describe, expect, it } from 'vitest';
import {
  calendarOffset,
  formatDuration,
  formatSpan,
  minutesPerDayToFinishIn,
  normalizePlan,
  planPath,
  practiceDaysFor,
  practiceDaysIn,
  soundWork,
} from '../src/dashboard/components/shadow/ipa/pathPlan';
import { PATH } from '../src/dashboard/components/shadow/ipa/pathOrder';
import { DEFAULT_IPA_PLAN, type IpaProgress } from '../src/common/types';

const TODAY = new Date(2026, 0, 5); // Monday

describe('soundWork', () => {
  it('costs nothing for a mastered sound', () => {
    const w = soundWork('s', { correct: 9, total: 10, lastSeen: 0 }, DEFAULT_IPA_PLAN);
    expect(w.minutes).toBe(0);
  });

  it('needs at least the listening target for a new sound', () => {
    const w = soundWork('s', undefined, { ...DEFAULT_IPA_PLAN, includeSpeaking: false });
    expect(w.listenAttempts).toBeGreaterThanOrEqual(10);
    expect(w.speakAttempts).toBe(0);
  });

  it('adds speaking attempts only when speaking is included', () => {
    const on = soundWork('s', undefined, { ...DEFAULT_IPA_PLAN, includeSpeaking: true });
    const off = soundWork('s', undefined, { ...DEFAULT_IPA_PLAN, includeSpeaking: false });
    expect(on.speakAttempts).toBeGreaterThanOrEqual(5);
    expect(on.minutes).toBeGreaterThan(off.minutes);
  });

  it('still asks for speaking when the learner already started it', () => {
    const w = soundWork(
      's',
      { correct: 4, total: 4, productionCorrect: 1, productionTotal: 2, lastSeen: 0 },
      { ...DEFAULT_IPA_PLAN, includeSpeaking: false },
    );
    expect(w.speakAttempts).toBeGreaterThan(0);
  });

  it('asks for more answers when accuracy is below 80%', () => {
    const behind = soundWork('s', { correct: 5, total: 10, lastSeen: 0 }, DEFAULT_IPA_PLAN);
    expect(behind.listenAttempts).toBeGreaterThan(10);
  });

  it('gives hard sounds more time', () => {
    const hard = soundWork('θ', undefined, DEFAULT_IPA_PLAN).minutes;
    const easy = soundWork('p', undefined, DEFAULT_IPA_PLAN).minutes;
    expect(hard).toBeCloseTo(easy * 1.5, 5);
  });

  it('is faster for the quick pace than the careful pace', () => {
    const quick = soundWork('p', undefined, { ...DEFAULT_IPA_PLAN, pace: 'quick' }).minutes;
    const careful = soundWork('p', undefined, { ...DEFAULT_IPA_PLAN, pace: 'careful' }).minutes;
    expect(quick).toBeLessThan(careful);
  });
});

describe('calendar math', () => {
  it('counts practice days', () => {
    expect(practiceDaysFor(0, 20)).toBe(0);
    expect(practiceDaysFor(61, 20)).toBe(4);
  });

  it('spreads practice days over weeks', () => {
    expect(calendarOffset(0, 5)).toBe(0);
    expect(calendarOffset(1, 5)).toBe(0);
    expect(calendarOffset(5, 5)).toBe(4);
    expect(calendarOffset(6, 5)).toBe(7);
    expect(calendarOffset(10, 5)).toBe(11);
    expect(calendarOffset(7, 7)).toBe(6);
  });

  it('counts the practice days inside a span', () => {
    expect(practiceDaysIn(14, 5)).toBe(10);
    expect(practiceDaysIn(30, 7)).toBe(30);
    expect(practiceDaysIn(9, 3)).toBe(5);
  });

  it('computes the daily minutes needed for a goal', () => {
    expect(minutesPerDayToFinishIn(600, 30, 5)).toBe(Math.ceil(600 / practiceDaysIn(30, 5)));
  });

  it('formats spans and durations', () => {
    expect(formatSpan(0)).toBe('today');
    expect(formatSpan(1)).toBe('1 day');
    expect(formatSpan(10)).toBe('10 days');
    expect(formatSpan(35)).toBe('5 weeks');
    expect(formatSpan(120)).toBe('4 months');
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(120)).toBe('2 h');
    expect(formatDuration(135)).toBe('2 h 15 min');
  });
});

describe('normalizePlan', () => {
  it('falls back to defaults and clamps bad input', () => {
    expect(normalizePlan(undefined)).toEqual(DEFAULT_IPA_PLAN);
    const bad = normalizePlan({ minutesPerDay: 9999, daysPerWeek: 0, pace: 'x' as never });
    expect(bad.minutesPerDay).toBe(120);
    expect(bad.daysPerWeek).toBe(1);
    expect(bad.pace).toBe('average');
  });
});

describe('planPath', () => {
  it('covers every sound and sums the sections', () => {
    const plan = planPath({}, DEFAULT_IPA_PLAN, TODAY);
    expect(plan.sounds).toBe(PATH.filter((n) => n.kind === 'sound').length);
    expect(plan.masteredSounds).toBe(0);
    expect(plan.remainingMinutes).toBe(plan.totalMinutes);
    expect(plan.sections.reduce((s, x) => s + x.remainingMinutes, 0)).toBe(plan.remainingMinutes);
  });

  it('gives a fresh plan of roughly 7 to 20 hours', () => {
    const plan = planPath({}, DEFAULT_IPA_PLAN, TODAY);
    expect(plan.totalMinutes).toBeGreaterThan(7 * 60);
    expect(plan.totalMinutes).toBeLessThan(20 * 60);
  });

  it('finishes sooner with more minutes per day', () => {
    const slow = planPath({}, { ...DEFAULT_IPA_PLAN, minutesPerDay: 10 }, TODAY);
    const fast = planPath({}, { ...DEFAULT_IPA_PLAN, minutesPerDay: 60 }, TODAY);
    expect(fast.finishDate.getTime()).toBeLessThan(slow.finishDate.getTime());
  });

  it('finishes sooner with more days per week', () => {
    const few = planPath({}, { ...DEFAULT_IPA_PLAN, daysPerWeek: 2 }, TODAY);
    const many = planPath({}, { ...DEFAULT_IPA_PLAN, daysPerWeek: 7 }, TODAY);
    expect(many.finishDate.getTime()).toBeLessThan(few.finishDate.getTime());
  });

  it('removes mastered sounds from the remaining time', () => {
    const progress: IpaProgress = {};
    for (const n of PATH) {
      if (n.kind === 'sound') progress[n.symbol] = { correct: 10, total: 10, lastSeen: 0 };
    }
    const plan = planPath(progress, DEFAULT_IPA_PLAN, TODAY);
    expect(plan.remainingMinutes).toBe(0);
    expect(plan.practiceDays).toBe(0);
    expect(plan.finishDate.getTime()).toBe(TODAY.getTime());
    expect(plan.masteredSounds).toBe(plan.sounds);
  });
});
