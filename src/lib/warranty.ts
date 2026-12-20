import { addMonths, dateOnly, daysBetween } from '@veedu/reminder-engine';
import type { Item, Warranty } from '../types';

export type WarrantyCoverageStatus = 'active' | 'expiring_soon' | 'expired' | 'lifetime' | 'missing_start';

export interface WarrantyEvaluation {
  warranty: Warranty;
  status: WarrantyCoverageStatus;
  startDate: string | null;
  computedEndDate: string | null;
  effectiveEndDate: string | null;
  daysRemaining: number | null;
  derivation: string;
  overridden: boolean;
}

export function evaluateWarranty(warranty: Warranty, item: Pick<Item, 'purchaseDate' | 'installationDate'>, today = dateOnly(new Date())): WarrantyEvaluation {
  const safeToday = dateOnly(today);
  let startDate: string | null = null;
  let startLabel = '';

  if (warranty.startRule === 'purchase_date') {
    startDate = item.purchaseDate ? dateOnly(item.purchaseDate) : null;
    startLabel = 'Purchase date';
  } else if (warranty.startRule === 'installation_date') {
    startDate = item.installationDate ? dateOnly(item.installationDate) : item.purchaseDate ? dateOnly(item.purchaseDate) : null;
    startLabel = item.installationDate ? 'Installation date' : 'Purchase date (installation date missing)';
  } else {
    startDate = warranty.customStartDate ? dateOnly(warranty.customStartDate) : null;
    startLabel = 'Custom start date';
  }

  if (warranty.isLifetime) {
    return {
      warranty,
      status: 'lifetime',
      startDate,
      computedEndDate: null,
      effectiveEndDate: null,
      daysRemaining: null,
      derivation: `Lifetime term recorded from ${startLabel}${startDate ? ` (${startDate})` : ''}. Confirm exclusions with brand.`,
      overridden: false,
    };
  }

  if (!startDate && !warranty.manualEndDateOverride) {
    return {
      warranty,
      status: 'missing_start',
      startDate: null,
      computedEndDate: null,
      effectiveEndDate: null,
      daysRemaining: null,
      derivation: `Missing ${startLabel.toLowerCase()} — enter it to compute the end date.`,
      overridden: false,
    };
  }

  const months = warranty.durationMonths ?? 0;
  const computedEndDate = startDate ? addMonths(startDate, months) : null;
  const overridden = !!warranty.manualEndDateOverride;
  const effectiveEndDate = overridden ? dateOnly(warranty.manualEndDateOverride!) : computedEndDate;
  const daysRemaining = effectiveEndDate ? daysBetween(safeToday, effectiveEndDate) : null;

  let status: WarrantyCoverageStatus = 'active';
  if (daysRemaining == null) status = 'missing_start';
  else if (daysRemaining < 0) status = 'expired';
  else if (daysRemaining <= 90) status = 'expiring_soon';

  const parts: string[] = [];
  if (startDate) {
    const yrs = months >= 12 && months % 12 === 0 ? `${months / 12} yr${months === 12 ? '' : 's'}` : `${months} mo`;
    parts.push(`${startLabel} (${startDate}) + ${yrs} = ${computedEndDate}`);
  }
  if (overridden) {
    parts.push(`Manually corrected to ${effectiveEndDate}${warranty.overrideReason ? ` (${warranty.overrideReason})` : ''}`);
  }
  if (warranty.exclusions) {
    parts.push(`Recorded exclusions: ${warranty.exclusions}`);
  }

  return {
    warranty,
    status,
    startDate,
    computedEndDate,
    effectiveEndDate,
    daysRemaining,
    derivation: parts.join(' · '),
    overridden,
  };
}

export interface CoverageTodaySummary {
  itemId: string;
  active: WarrantyEvaluation[];
  expired: WarrantyEvaluation[];
  missingStart: WarrantyEvaluation[];
  hasAnyActive: boolean;
  disclaimer: string;
}

export function getCoverageToday(item: Item, warranties: Warranty[], today = dateOnly(new Date())): CoverageTodaySummary {
  const evals = warranties
    .filter((w) => w.itemId === item.id && !w.deletedAt)
    .map((w) => evaluateWarranty(w, item, today))
    .sort((a, b) => {
      if (a.status === 'lifetime' && b.status !== 'lifetime') return -1;
      if (b.status === 'lifetime' && a.status !== 'lifetime') return 1;
      return (b.daysRemaining ?? -99999) - (a.daysRemaining ?? -99999);
    });

  const active = evals.filter((e) => e.status === 'active' || e.status === 'expiring_soon' || e.status === 'lifetime');
  const expired = evals.filter((e) => e.status === 'expired');
  const missingStart = evals.filter((e) => e.status === 'missing_start');

  return {
    itemId: item.id,
    active,
    expired,
    missingStart,
    hasAnyActive: active.length > 0,
    disclaimer: 'Stored paperwork only. Confirm actual warranty eligibility and exclusions with the brand.',
  };
}

export interface ExpiryBucketEntry {
  kind: 'warranty' | 'amc';
  id: string;
  title: string;
  subtitle: string;
  endDate: string;
  daysRemaining: number;
  itemId?: string;
}

export function buildExpiryTimeline(
  items: Item[],
  warranties: Warranty[],
  amcs: Array<{ id: string; vendorName: string; endDate: string; itemIds: string[]; deletedAt?: string }>,
  today = dateOnly(new Date()),
): {
  next30: ExpiryBucketEntry[];
  next90: ExpiryBucketEntry[];
  next365: ExpiryBucketEntry[];
  expiredRecent: ExpiryBucketEntry[];
  byMonth: Array<{ month: string; count: number; entries: ExpiryBucketEntry[] }>;
} {
  const itemById = new Map(items.map((i) => [i.id, i]));
  const all: ExpiryBucketEntry[] = [];

  for (const w of warranties) {
    if (w.deletedAt || w.isLifetime) continue;
    const item = itemById.get(w.itemId);
    if (!item || item.deletedAt) continue;
    const ev = evaluateWarranty(w, item, today);
    if (!ev.effectiveEndDate || ev.daysRemaining == null) continue;
    all.push({
      kind: 'warranty',
      id: w.id,
      title: `${item.name}${w.componentName ? ` (${w.componentName})` : ''}`,
      subtitle: `${w.provider} · ${w.type}`,
      endDate: ev.effectiveEndDate,
      daysRemaining: ev.daysRemaining,
      itemId: item.id,
    });
  }

  for (const a of amcs) {
    if (a.deletedAt) continue;
    const endDate = dateOnly(a.endDate);
    const daysRemaining = daysBetween(today, endDate);
    all.push({
      kind: 'amc',
      id: a.id,
      title: `AMC — ${a.vendorName}`,
      subtitle: `${a.itemIds.length} covered item(s)`,
      endDate,
      daysRemaining,
      itemId: a.itemIds[0],
    });
  }

  all.sort((a, b) => a.daysRemaining - b.daysRemaining);

  const monthMap = new Map<string, ExpiryBucketEntry[]>();
  for (const entry of all) {
    if (entry.daysRemaining < 0 || entry.daysRemaining > 365) continue;
    const m = entry.endDate.slice(0, 7);
    const list = monthMap.get(m) ?? [];
    list.push(entry);
    monthMap.set(m, list);
  }

  return {
    next30: all.filter((e) => e.daysRemaining >= 0 && e.daysRemaining <= 30),
    next90: all.filter((e) => e.daysRemaining > 30 && e.daysRemaining <= 90),
    next365: all.filter((e) => e.daysRemaining > 90 && e.daysRemaining <= 365),
    expiredRecent: all.filter((e) => e.daysRemaining < 0 && e.daysRemaining >= -180),
    byMonth: Array.from(monthMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, entries]) => ({ month, count: entries.length, entries })),
  };
}
