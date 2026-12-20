import { daysBetween, dateOnly } from '@veedu/reminder-engine';
import { APP_CONFIG } from '../config';
import type { AmcContract, ServiceLog } from '../types';

export interface AmcStatusSummary {
  contract: AmcContract;
  daysUntilExpiry: number;
  isActive: boolean;
  isExpiringSoon: boolean;
  visitsPromised: number;
  visitsDelivered: number;
  expectedVisitsToDate: number;
  visitsBehind: number;
  hasMissedVisits: boolean;
  nextScheduledVisit: string | null;
}

export function evaluateAmcContract(contract: AmcContract, today = dateOnly(new Date())): AmcStatusSummary {
  const safeToday = dateOnly(today);
  const start = dateOnly(contract.startDate);
  const end = dateOnly(contract.endDate);
  const totalDays = Math.max(1, daysBetween(start, end));
  const elapsedDays = Math.max(0, Math.min(totalDays, daysBetween(start, safeToday)));
  const daysUntilExpiry = daysBetween(safeToday, end);
  const visitsPromised = Math.max(0, Math.round(contract.visitsPromisedPerYear * (totalDays / 365)));
  const visitsDelivered = contract.visits.filter((v) => v.completed).length;

  const expectedVisitsToDate = Math.min(
    visitsPromised,
    Math.floor((elapsedDays / totalDays) * visitsPromised + 0.01),
  );
  const visitsBehind = Math.max(0, expectedVisitsToDate - visitsDelivered);

  const upcomingScheduled = contract.scheduledVisitDates
    .map(dateOnly)
    .filter((d) => d >= safeToday)
    .sort();

  return {
    contract,
    daysUntilExpiry,
    isActive: daysUntilExpiry >= 0 && safeToday >= start,
    isExpiringSoon: daysUntilExpiry >= 0 && daysUntilExpiry <= 45,
    visitsPromised: Math.max(contract.visitsPromisedPerYear, visitsPromised),
    visitsDelivered,
    expectedVisitsToDate,
    visitsBehind,
    hasMissedVisits: visitsBehind > 0,
    nextScheduledVisit: upcomingScheduled[0] ?? null,
  };
}

export interface RepeatFailureReport {
  itemId: string;
  isRepeatedFailure: boolean;
  recentRepairCount: number;
  windowDays: number;
  totalRepairCount: number;
  cumulativeRepairCost: number;
  recentRepairCost: number;
  summary: string;
}

/**
 * Calm, factual repeated-failure detector. Never makes legal or warranty claims;
 * simply surfaces repair frequency and cumulative spend inside the user's window.
 */
export function detectRepeatFailure(
  itemId: string,
  logs: ServiceLog[],
  today = dateOnly(new Date()),
  windowDays = APP_CONFIG.repeatFailureWindowDays,
  countThreshold = APP_CONFIG.repeatFailureCountThreshold,
): RepeatFailureReport {
  const itemLogs = logs
    .filter((l) => l.itemId === itemId && !l.deletedAt)
    .sort((a, b) => b.complaintDate.localeCompare(a.complaintDate));

  const recentLogs = itemLogs.filter((l) => {
    const age = daysBetween(dateOnly(l.complaintDate), dateOnly(today));
    return age >= 0 && age <= windowDays;
  });

  const cumulativeRepairCost = itemLogs.reduce((sum, l) => sum + (l.wasCharged ? Number(l.costPaid) || 0 : 0), 0);
  const recentRepairCost = recentLogs.reduce((sum, l) => sum + (l.wasCharged ? Number(l.costPaid) || 0 : 0), 0);
  const isRepeatedFailure = recentLogs.length >= countThreshold;

  const summary = isRepeatedFailure
    ? `${recentLogs.length} service requests logged in the last ${windowDays} days (₹${recentRepairCost.toLocaleString('en-IN')} recent, ₹${cumulativeRepairCost.toLocaleString('en-IN')} total across ${itemLogs.length} logs).`
    : itemLogs.length > 0
      ? `${itemLogs.length} service log(s) recorded (₹${cumulativeRepairCost.toLocaleString('en-IN')} total charged).`
      : 'No service requests logged yet.';

  return {
    itemId,
    isRepeatedFailure,
    recentRepairCount: recentLogs.length,
    windowDays,
    totalRepairCount: itemLogs.length,
    cumulativeRepairCost,
    recentRepairCost,
    summary,
  };
}
