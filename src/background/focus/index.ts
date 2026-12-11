// Focus check-in entry points for the background service worker.

import type { Message, Response, Settings } from '../../common/types';
import { STORAGE_KEYS } from '../../common/types';
import * as storage from '../../common/storage';
import type { FocusDaySummary, FocusReport, TopTitle } from '../../common/focus/aggregate';
import {
  MIN_LISTED_MS,
  buildReport,
  localDateKey,
  periodDates,
  reportDates,
  summarizeDay,
} from '../../common/focus/aggregate';
import { setDomainCategory } from '../../common/focus/classify';
import { normalizeDomainInput } from '../../common/focus/domain';
import {
  applyTitleRuleToStored,
  deleteAllFocusData,
  exportFocusData,
  getCheckinState,
  getFocusDays,
  getTitleDays,
  pruneFocusData,
} from '../../common/focus/store';
import { clampTitleRetention, sumTitleUsage, topTitles, validateTitleRule } from '../../common/focus/titles';
import type { FocusWindowDetail } from '../../common/focus/window';
import { MAX_WINDOW_MS, buildWindowDetail, windowDates } from '../../common/focus/window';
import {
  ALARM_FOCUS_CHECKIN,
  getFocusStatus,
  handleCheckinAlarm,
  initFocusNotifier,
  scheduleCheckin,
  sendTestNotification,
  snoozeFocus,
} from './notifier';
import { ALARM_FOCUS_TICK, applyIdleInterval, flushFocus, initFocusTracker, runTracker } from './tracker';

export interface FocusToday {
  enabled: boolean;
  summary: FocusDaySummary;
  snoozeUntil: number;
}

const FOCUS_SETTING_KEYS: Array<keyof Settings> = [
  'focusEnabled',
  'focusIntervalMin',
  'focusIdleTimeoutSec',
  'focusTrackIncognito',
  'focusDistractingDomains',
  'focusWorkDomains',
  'focusTimeRules',
  // A rule change must reach the open segment now, not at the next tab switch.
  'focusTitleRules',
];

const RETENTION_KEYS: Array<keyof Settings> = ['focusRetentionDays', 'focusTitleRetentionDays'];

function changed(keys: Array<keyof Settings>, oldValue: Partial<Settings> | undefined, newValue: Partial<Settings> | undefined): boolean {
  return keys.some(k => JSON.stringify(oldValue?.[k]) !== JSON.stringify(newValue?.[k]));
}

function prune(): void {
  void storage
    .getSettings()
    .then(s => pruneFocusData(s.focusRetentionDays, Date.now(), s.focusTitleRetentionDays))
    .catch(err => console.warn('[ScrollLearn] focus prune failed:', err));
}

const REPORT_TITLES_PER_DOMAIN = 50;

async function addReportTitles(report: FocusReport): Promise<FocusReport> {
  const settings = await storage.getSettings();
  const days = await getTitleDays(periodDates(report.range, report.start));
  const usage = sumTitleUsage(Object.values(days).map(d => d?.total ?? {}));
  const top = report.top.filter(t => t.ms >= MIN_LISTED_MS);
  const titles: Record<string, TopTitle[]> = {};
  for (const t of top) {
    const list = topTitles(usage, t.domain, REPORT_TITLES_PER_DOMAIN).filter(x => x.ms >= MIN_LISTED_MS);
    if (list.length > 0) titles[t.domain] = list;
  }
  return {
    ...report,
    top,
    titles,
    titleRetentionDays: clampTitleRetention(settings.focusTitleRetentionDays, settings.focusRetentionDays),
  };
}

export function initFocus(): void {
  initFocusTracker();
  initFocusNotifier();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[STORAGE_KEYS.SETTINGS]) return;
    const { oldValue, newValue } = changes[STORAGE_KEYS.SETTINGS];
    const before = oldValue as Partial<Settings> | undefined;
    const after = newValue as Partial<Settings> | undefined;
    if (changed(RETENTION_KEYS, before, after)) prune();
    if (!changed(FOCUS_SETTING_KEYS, before, after)) return;
    void applyIdleInterval().catch(() => undefined);
    void scheduleCheckin().catch(() => undefined);
    void flushFocus();
  });
  prune();
}

// Returns true when the alarm belonged to focus check-in.
export async function handleFocusAlarm(name: string): Promise<boolean> {
  if (name === ALARM_FOCUS_TICK) {
    await flushFocus();
    return true;
  }
  if (name === ALARM_FOCUS_CHECKIN) {
    await handleCheckinAlarm();
    return true;
  }
  return false;
}

type FocusMessage = Extract<
  Message,
  {
    type:
      | 'get_focus_today'
      | 'get_focus_report'
      | 'get_focus_window'
      | 'focus_mark_domain'
      | 'focus_snooze'
      | 'focus_export'
      | 'focus_delete_all'
      | 'focus_test_notification'
      | 'get_focus_status'
      | 'focus_apply_title_rule';
  }
>;

export async function handleFocusMessage(message: FocusMessage): Promise<Response<unknown>> {
  try {
    switch (message.type) {
      case 'get_focus_today': {
        // Flush first so the popup also shows the seconds since the last event.
        await flushFocus();
        const today = localDateKey(Date.now());
        const [days, settings, checkin] = await Promise.all([
          getFocusDays([today]),
          storage.getSettings(),
          getCheckinState(),
        ]);
        const data: FocusToday = {
          enabled: settings.focusEnabled,
          summary: summarizeDay(days[today], today),
          snoozeUntil: checkin.snoozeUntil > Date.now() ? checkin.snoozeUntil : 0,
        };
        return { ok: true, data };
      }
      case 'get_focus_report': {
        // No flush here: the Stats panel reloads on focus day writes, and a
        // flush would write again and loop. The 1-minute heartbeat is enough.
        const days = await getFocusDays(reportDates(message.range, message.anchor));
        const data = await addReportTitles(buildReport(message.range, message.anchor, days));
        return { ok: true, data };
      }
      case 'get_focus_window': {
        const { start, end } = message;
        if (!(end > start) || end - start > MAX_WINDOW_MS) return { ok: false, error: 'Not a check-in window' };
        const dates = windowDates(start, end);
        const [days, titleDays] = await Promise.all([getFocusDays(dates), getTitleDays(dates)]);
        const data: FocusWindowDetail = buildWindowDetail(days, titleDays, start, end);
        return { ok: true, data };
      }
      case 'focus_mark_domain': {
        const domain = normalizeDomainInput(message.domain);
        if (!domain) return { ok: false, error: 'Not a domain' };
        const settings = await storage.getSettings();
        const updated = await storage.saveSettings(setDomainCategory(settings, domain, message.category));
        return { ok: true, data: updated };
      }
      case 'focus_snooze':
        return { ok: true, data: await snoozeFocus(message.minutes) };
      case 'focus_export':
        return { ok: true, data: await exportFocusData(message.format) };
      case 'focus_delete_all':
        // Inside the tracker queue, so no step can write the old segment back.
        await runTracker(async () => {
          await deleteAllFocusData();
        });
        await flushFocus();
        return { ok: true };
      case 'focus_test_notification':
        await sendTestNotification();
        return { ok: true };
      case 'get_focus_status':
        return { ok: true, data: await getFocusStatus() };
      case 'focus_apply_title_rule': {
        const invalid = validateTitleRule(message.rule);
        if (invalid) return { ok: false, error: invalid };
        // Flush first, so the open segment is stored and rewritten too.
        await flushFocus();
        return { ok: true, data: await applyTitleRuleToStored({ ...message.rule, enabled: true }) };
      }
    }
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}
