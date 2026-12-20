import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  adjustForQuietHours,
  buildDigest,
  buildNotificationPlan,
  computeReminderState,
  generateICalFeed,
  isWithinQuietHours,
  rescheduleAfterCompletion,
  skipReminder,
  snoozeReminder,
  type ReminderInput,
} from './index';

const baseReminder: ReminderInput = {
  id: 'rem-ro-1',
  entityId: 'item-ro',
  title: 'RO Sediment Filter',
  kind: 'chore',
  mode: 'both',
  dueDate: '2026-12-30',
  intervalDays: 180,
  usageUnit: 'litres',
  currentUsage: 2400,
  dueUsage: 3000,
  intervalUsage: 3000,
  avgDailyUsage: 20,
  recurring: true,
  leadDays: [30, 7, 1],
  important: true,
  enabled: true,
  ruleSource: 'Check your manual',
};

describe('@veedu/reminder-engine', () => {
  it('handles date-only triggers across overdue, due, soon, upcoming', () => {
    const r: ReminderInput = { ...baseReminder, mode: 'date', dueDate: '2026-12-25', leadDays: [10] };
    expect(computeReminderState(r, { today: '2026-12-26' }).status).toBe('overdue');
    expect(computeReminderState(r, { today: '2026-12-25' }).status).toBe('due');
    expect(computeReminderState(r, { today: '2026-12-20' }).status).toBe('soon');
    expect(computeReminderState(r, { today: '2026-12-01' }).status).toBe('upcoming');
  });

  it('handles usage-only triggers and estimates date from average usage', () => {
    const r: ReminderInput = {
      ...baseReminder,
      mode: 'usage',
      dueDate: undefined,
      dueUsage: 3000,
      currentUsage: 2900,
      avgDailyUsage: 10,
      leadDays: [14],
    };
    const state = computeReminderState(r, { today: '2026-12-20' });
    expect(state.usageRemaining).toBe(100);
    expect(state.estimatedUsageDate).toBe('2026-12-30');
    expect(state.status).toBe('soon');
  });

  it('triggers on whichever comes first in both mode', () => {
    const state = computeReminderState(baseReminder, {
      today: '2026-12-20',
      usageByEntity: { 'item-ro': 3050 },
    });
    expect(state.status).toBe('overdue');
    expect(state.escalationLevel).toBe(1);
  });

  it('reschedules from actual completion date and reading', () => {
    const patch = rescheduleAfterCompletion(baseReminder, {
      completedDate: '2027-01-05',
      completedUsage: 3120,
    });
    expect(patch.dueDate).toBe(addDays('2027-01-05', 180));
    expect(patch.dueUsage).toBe(6120);
    expect(patch.snoozeCount).toBe(0);
    expect(patch.lastDoneDate).toBe('2027-01-05');
  });

  it('disables one-off reminders upon completion', () => {
    const oneOff: ReminderInput = { ...baseReminder, recurring: false };
    expect(rescheduleAfterCompletion(oneOff, { completedDate: '2026-12-20' }).enabled).toBe(false);
  });

  it('skips with reason and advances recurring schedule', () => {
    const patch = skipReminder(baseReminder, 'Technician unavailable', '2026-12-20');
    expect(patch.skipReason).toBe('Technician unavailable');
    expect(patch.dueDate).toBe(addDays('2026-12-20', 180));
    expect(patch.dueUsage).toBe(5400);
  });

  it('enforces snooze limit on important reminders', () => {
    expect(snoozeReminder({ ...baseReminder, snoozeCount: 2, maxSnoozes: 3 }, 3, '2026-12-20')).not.toBeNull();
    expect(snoozeReminder({ ...baseReminder, snoozeCount: 3, maxSnoozes: 3 }, 3, '2026-12-20')).toBeNull();
  });

  it('shifts notifications out of quiet hours and includes escalations', () => {
    expect(isWithinQuietHours(23, { enabled: true, startHour: 22, endHour: 7 })).toBe(true);
    expect(adjustForQuietHours('2026-12-20', 23, { enabled: true, startHour: 22, endHour: 7 })).toEqual({
      day: '2026-12-21',
      hour: 7,
    });
    const plan = buildNotificationPlan([baseReminder], { today: '2026-12-20' }, {
      preferredHour: 23,
      quietHours: { enabled: true, startHour: 22, endHour: 7 },
    });
    expect(plan.length).toBeGreaterThan(0);
    expect(plan.every((p) => p.scheduledHour === 7 && p.shiftedForQuietHours)).toBe(true);
    expect(plan.some((p) => p.escalation)).toBe(true);
  });

  it('builds daily and weekly digests cleanly', () => {
    const overdue: ReminderInput = { ...baseReminder, id: 'r1', mode: 'date', dueDate: '2026-12-18' };
    const soon: ReminderInput = { ...baseReminder, id: 'r2', mode: 'date', dueDate: '2026-12-24' };
    const weekly = buildDigest([overdue, soon], { today: '2026-12-20' }, 'weekly');
    expect(weekly.overdue).toHaveLength(1);
    expect(weekly.comingUp).toHaveLength(1);
    const daily = buildDigest([overdue, soon], { today: '2026-12-20' }, 'daily');
    expect(daily.comingUp).toHaveLength(0);
  });

  it('exports valid RFC 5545 iCalendar with Tamil text folding, updates, and cancellations', () => {
    const cancelled: ReminderInput = {
      ...baseReminder,
      id: 'rem-cancel',
      title: 'நீக்கப்பட்ட நினைவூட்டல் - RO வடிகட்டி',
      enabled: false,
    };
    const ics = generateICalFeed([baseReminder, cancelled], { today: '2026-12-20' }, {
      includeCancelled: true,
      sequenceById: { 'rem-ro-1': 3 },
      entityLabels: { 'item-ro': 'Kent Grand RO' },
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SEQUENCE:3');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('BEGIN:VALARM');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('clamps month-end dates properly', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
  });
});
