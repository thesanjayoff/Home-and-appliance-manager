import {
  buildDigest,
  buildNotificationPlan,
  dateOnly,
  DEFAULT_QUIET_HOURS,
  generateICalFeed,
  type HouseholdDigest,
  type QuietHoursConfig,
  type ReminderInput,
} from '@veedu/reminder-engine';
import { APP_NAME, STORAGE_KEYS } from '../config';
import type { AppReminderRecord } from '../types';

export function loadQuietHours(): QuietHoursConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.quietHours);
    if (raw) return JSON.parse(raw) as QuietHoursConfig;
  } catch {
    // ignore
  }
  return DEFAULT_QUIET_HOURS;
}

export function saveQuietHours(cfg: QuietHoursConfig): void {
  try {
    localStorage.setItem(STORAGE_KEYS.quietHours, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function toEngineReminder(r: AppReminderRecord): ReminderInput {
  return {
    id: r.id,
    entityId: r.entityId,
    title: r.title,
    kind: r.kind,
    mode: r.mode,
    dueDate: r.dueDate,
    intervalDays: r.intervalDays,
    usageUnit: r.usageUnit,
    currentUsage: r.currentUsage,
    dueUsage: r.dueUsage,
    intervalUsage: r.intervalUsage,
    avgDailyUsage: r.avgDailyUsage,
    recurring: r.recurring,
    leadDays: r.leadDays,
    important: r.important,
    enabled: r.enabled,
    snoozeUntil: r.snoozeUntil,
    snoozeCount: r.snoozeCount,
    maxSnoozes: r.maxSnoozes,
    lastDoneDate: r.lastDoneDate,
    lastDoneUsage: r.lastDoneUsage,
    lastSkippedDate: r.lastSkippedDate,
    skipReason: r.skipReason,
    ruleSource: r.ruleSource,
    assignedTo: r.assignedMemberId,
    updatedAt: r.updatedAt,
    deletedAt: r.deletedAt,
  };
}

export function getHouseholdDigest(reminders: AppReminderRecord[], period: 'daily' | 'weekly', today = dateOnly(new Date())): HouseholdDigest {
  return buildDigest(reminders.map(toEngineReminder), { today }, period);
}

export function exportRemindersAsIcs(
  reminders: AppReminderRecord[],
  entityLabels: Record<string, string>,
  today = dateOnly(new Date()),
): string {
  return generateICalFeed(reminders.map(toEngineReminder), { today }, {
    productId: `-//${APP_NAME}//Household Reminders//EN`,
    calendarName: `${APP_NAME} Household Reminders`,
    entityLabels,
    includeCancelled: true,
    disclaimer: 'Check your manual for maintenance intervals and verify bill due dates on official portals.',
  });
}

export async function requestLocalNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export async function showLocalNotification(title: string, body: string): Promise<boolean> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.showNotification) {
      await reg.showNotification(title, { body, icon: '/icon.svg', badge: '/icon.svg' });
      return true;
    }
    new Notification(title, { body, icon: '/icon.svg' });
    return true;
  } catch {
    return false;
  }
}

export function getScheduledPlanPreview(reminders: AppReminderRecord[], today = dateOnly(new Date())) {
  return buildNotificationPlan(reminders.map(toEngineReminder), { today }, {
    quietHours: loadQuietHours(),
    preferredHour: 9,
    horizonDays: 90,
  });
}

export interface BatteryGuidance {
  brand: string;
  tipEn: string;
  tipTa: string;
}

export const OEM_BATTERY_GUIDANCE: BatteryGuidance[] = [
  {
    brand: 'Xiaomi / Redmi / Poco (MIUI / HyperOS)',
    tipEn: 'Settings → Apps → Browser / App → Battery saver → No restrictions. Enable Autostart so scheduled alerts survive reboots.',
    tipTa: 'அமைப்புகள் → செயலிகள் → பேட்டரி சேமிப்பான் → கட்டுப்பாடு இல்லை என்பதைத் தேர்ந்தெடுக்கவும்.',
  },
  {
    brand: 'Samsung (One UI)',
    tipEn: 'Settings → Device care → Battery → Background usage limits → Never sleeping apps → add your browser or installed app.',
    tipTa: 'அமைப்புகள் → பேட்டரி → பின்புலப் பயன்பாட்டு வரம்புகள் → தூங்காத செயலிகளில் சேர்க்கவும்.',
  },
  {
    brand: 'OnePlus / Realme / Oppo (ColorOS)',
    tipEn: 'App info → Battery usage → Allow background activity and Allow auto-launch.',
    tipTa: 'செயலி தகவல் → பேட்டரி பயன்பாடு → பின்புல செயல்பாட்டை அனுமதிக்கவும்.',
  },
  {
    brand: 'Vivo / iQOO (Funtouch OS)',
    tipEn: 'Battery → Background power consumption management → allow high background power usage.',
    tipTa: 'பேட்டரி → பின்புல மின் நுகர்வு மேலாண்மை → அனுமதிக்கவும்.',
  },
  {
    brand: 'Reliable fallback (All phones)',
    tipEn: 'Export the .ics calendar feed into Google Calendar, Apple Calendar, or Fossify Calendar for OS-level offline alarms.',
    tipTa: '.ics நாட்காட்டி கோப்பை உங்கள் போன் நாட்காட்டியில் இறக்குமதி செய்தால் நம்பகமான அலாரம் கிடைக்கும்.',
  },
];
