import { estimateApplianceEnergy, type TariffCode } from '@veedu/tariff-engine';
import { addDays, daysBetween, dateOnly } from '@veedu/reminder-engine';
import type { AmcContract, GasCylinderLog, Item, ServiceLog, Warranty } from '../types';
import { getCoverageToday } from './warranty';

export interface RepairVsReplaceInput {
  item: Item;
  warranties: Warranty[];
  amcs: AmcContract[];
  serviceLogs: ServiceLog[];
  nextRepairCost: number;
  replacementCost: number;
  replacementPowerWatts?: number;
  tariffCode?: TariffCode;
  customFlatRatePerUnit?: number;
  baselineBiMonthlyUnits?: number;
  today?: string;
}

export interface RepairVsReplaceComparison {
  ageYears: number;
  expectedLifetimeYears: number;
  lifeUsedPercent: number;
  remainingYearsEst: number;
  cumulativeRepairCost: number;
  nextRepairCost: number;
  totalRepairPlusPast: number;
  replacementCost: number;
  repairToReplacementPct: number;
  hasActiveWarranty: boolean;
  hasActiveAmc: boolean;
  annualRunningCostCurrent: number | null;
  annualRunningCostReplacement: number | null;
  annualEnergySavingsEst: number | null;
  /** Factual comparative insight — never pushes a purchase. */
  neutralSummary: string;
  assumptions: string[];
  disclaimer: string;
}

export function compareRepairVsReplace(input: RepairVsReplaceInput): RepairVsReplaceComparison {
  const today = dateOnly(input.today || new Date());
  const purchase = input.item.purchaseDate ? dateOnly(input.item.purchaseDate) : today;
  const ageYears = Math.max(0, Math.round((daysBetween(purchase, today) / 365.25) * 10) / 10);
  const expectedLifetimeYears = Math.max(1, input.item.expectedLifetimeYears ?? 8);
  const lifeUsedPercent = Math.min(200, Math.round((ageYears / expectedLifetimeYears) * 100));
  const remainingYearsEst = Math.max(0, Math.round((expectedLifetimeYears - ageYears) * 10) / 10);

  const logs = input.serviceLogs.filter((l) => l.itemId === input.item.id && !l.deletedAt);
  const cumulativeRepairCost = logs.reduce((s, l) => s + (l.wasCharged ? Number(l.costPaid) || 0 : 0), 0);
  const totalRepairPlusPast = cumulativeRepairCost + Math.max(0, input.nextRepairCost);
  const replacementCost = Math.max(1, input.replacementCost);
  const repairToReplacementPct = Math.round((input.nextRepairCost / replacementCost) * 100);

  const coverage = getCoverageToday(input.item, input.warranties, today);
  const hasActiveWarranty = coverage.hasAnyActive;
  const hasActiveAmc = input.amcs.some(
    (a) => !a.deletedAt && a.itemIds.includes(input.item.id) && dateOnly(a.endDate) >= today,
  );

  let annualRunningCostCurrent: number | null = null;
  let annualRunningCostReplacement: number | null = null;
  let annualEnergySavingsEst: number | null = null;

  if (input.item.powerWatts && input.item.dailyUsageHours) {
    const cur = estimateApplianceEnergy({
      powerWatts: input.item.powerWatts,
      dailyHours: input.item.dailyUsageHours,
      code: input.tariffCode ?? 'TN_LT_IA',
      customFlatRatePerUnit: input.customFlatRatePerUnit,
      householdBaselineBiMonthlyUnits: input.baselineBiMonthlyUnits ?? 450,
    });
    annualRunningCostCurrent = cur.estimatedAnnualCost;
    if (input.replacementPowerWatts && input.replacementPowerWatts > 0) {
      const rep = estimateApplianceEnergy({
        powerWatts: input.replacementPowerWatts,
        dailyHours: input.item.dailyUsageHours,
        code: input.tariffCode ?? 'TN_LT_IA',
        customFlatRatePerUnit: input.customFlatRatePerUnit,
        householdBaselineBiMonthlyUnits: input.baselineBiMonthlyUnits ?? 450,
      });
      annualRunningCostReplacement = rep.estimatedAnnualCost;
      annualEnergySavingsEst = cur.estimatedAnnualCost - rep.estimatedAnnualCost;
    }
  }

  let neutralSummary: string;
  if (hasActiveWarranty || hasActiveAmc) {
    neutralSummary = 'Active warranty or AMC is recorded in your files. Check your stored terms with the brand/vendor before paying for a repair or considering replacement.';
  } else if (repairToReplacementPct >= 50 && lifeUsedPercent >= 75) {
    neutralSummary = `The next repair estimate is ${repairToReplacementPct}% of a replacement, and ${lifeUsedPercent}% of your entered expected lifetime has passed. Households often compare both total cost and repair reliability before deciding.`;
  } else if (repairToReplacementPct <= 25) {
    neutralSummary = `The next repair estimate is ${repairToReplacementPct}% of replacement cost. Repairing keeps existing embodied materials in use if the appliance otherwise works reliably.`;
  } else {
    neutralSummary = `Next repair is ${repairToReplacementPct}% of replacement cost with roughly ${remainingYearsEst} yr(s) left in your entered expected lifetime.`;
  }

  return {
    ageYears,
    expectedLifetimeYears,
    lifeUsedPercent,
    remainingYearsEst,
    cumulativeRepairCost,
    nextRepairCost: Math.max(0, input.nextRepairCost),
    totalRepairPlusPast,
    replacementCost,
    repairToReplacementPct,
    hasActiveWarranty,
    hasActiveAmc,
    annualRunningCostCurrent,
    annualRunningCostReplacement,
    annualEnergySavingsEst,
    neutralSummary,
    assumptions: [
      `Expected lifetime: ${expectedLifetimeYears} years (user-entered).`,
      `Next repair estimate: ₹${Math.max(0, input.nextRepairCost).toLocaleString('en-IN')} (user-entered).`,
      `Replacement estimate: ₹${replacementCost.toLocaleString('en-IN')} (user-entered).`,
      input.item.powerWatts && input.item.dailyUsageHours
        ? `Energy cost estimate uses ${input.item.powerWatts}W × ${input.item.dailyUsageHours}h/day — not measured consumption.`
        : 'No power rating/hours entered, so energy running cost is omitted.',
    ],
    disclaimer: 'Transparent estimate only. Verify repair quotes, warranty coverage, and disposal options independently.',
  };
}

export interface CostOfOwnershipRow {
  itemId: string;
  name: string;
  category: Item['category'];
  purchaseCost: number;
  repairCost: number;
  amcShareCost: number;
  annualEnergyEst: number;
  totalOwnedCost: number;
}

export function computeCostOfOwnership(
  items: Item[],
  serviceLogs: ServiceLog[],
  amcs: AmcContract[],
  tariffCode: TariffCode = 'TN_LT_IA',
): { rows: CostOfOwnershipRow[]; totalByCategory: Record<string, number>; grandTotal: number } {
  const repairByItem = new Map<string, number>();
  for (const log of serviceLogs) {
    if (log.deletedAt || !log.wasCharged) continue;
    repairByItem.set(log.itemId, (repairByItem.get(log.itemId) ?? 0) + (Number(log.costPaid) || 0));
  }

  const amcShareByItem = new Map<string, number>();
  for (const amc of amcs) {
    if (amc.deletedAt || !amc.itemIds.length) continue;
    const share = (Number(amc.fee) || 0) / amc.itemIds.length;
    for (const id of amc.itemIds) {
      amcShareByItem.set(id, (amcShareByItem.get(id) ?? 0) + share);
    }
  }

  const totalByCategory: Record<string, number> = {};
  const rows: CostOfOwnershipRow[] = items
    .filter((i) => !i.deletedAt)
    .map((item) => {
      const purchaseCost = Number(item.price) || 0;
      const repairCost = Math.round(repairByItem.get(item.id) ?? 0);
      const amcShareCost = Math.round(amcShareByItem.get(item.id) ?? 0);
      const annualEnergyEst =
        item.powerWatts && item.dailyUsageHours
          ? estimateApplianceEnergy({
              powerWatts: item.powerWatts,
              dailyHours: item.dailyUsageHours,
              code: tariffCode,
            }).estimatedAnnualCost
          : 0;
      const totalOwnedCost = purchaseCost + repairCost + amcShareCost + annualEnergyEst;
      totalByCategory[item.category] = (totalByCategory[item.category] ?? 0) + totalOwnedCost;
      return {
        itemId: item.id,
        name: item.name,
        category: item.category,
        purchaseCost,
        repairCost,
        amcShareCost,
        annualEnergyEst,
        totalOwnedCost,
      };
    })
    .sort((a, b) => b.totalOwnedCost - a.totalOwnedCost);

  const grandTotal = rows.reduce((s, r) => s + r.totalOwnedCost, 0);
  return { rows, totalByCategory, grandTotal };
}

export interface GasCylinderForecast {
  averageCycleDays: number | null;
  lastDeliveryDate: string | null;
  estimatedNextDueDate: string | null;
  daysUntilEstimate: number | null;
  note: string;
}

export function estimateNextGasRefill(logs: GasCylinderLog[], today = dateOnly(new Date())): GasCylinderForecast {
  const sorted = logs
    .filter((l) => !l.deletedAt)
    .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate));
  if (sorted.length === 0) {
    return {
      averageCycleDays: null,
      lastDeliveryDate: null,
      estimatedNextDueDate: null,
      daysUntilEstimate: null,
      note: 'Log at least two cylinder deliveries to estimate your household cycle.',
    };
  }
  const last = sorted[sorted.length - 1];
  if (sorted.length < 2) {
    return {
      averageCycleDays: null,
      lastDeliveryDate: dateOnly(last.deliveryDate),
      estimatedNextDueDate: null,
      daysUntilEstimate: null,
      note: 'One delivery logged so far. Add another delivery date to compute your average usage cycle.',
    };
  }
  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const gap = daysBetween(sorted[i - 1].deliveryDate, sorted[i].deliveryDate);
    if (gap >= 5 && gap <= 180) gaps.push(gap);
  }
  if (!gaps.length) {
    return {
      averageCycleDays: null,
      lastDeliveryDate: dateOnly(last.deliveryDate),
      estimatedNextDueDate: null,
      daysUntilEstimate: null,
      note: 'Need varied delivery dates to calculate an average cycle.',
    };
  }
  const averageCycleDays = Math.round(gaps.reduce((s, g) => s + g, 0) / gaps.length);
  const estimatedNextDueDate = addDays(last.deliveryDate, averageCycleDays);
  return {
    averageCycleDays,
    lastDeliveryDate: dateOnly(last.deliveryDate),
    estimatedNextDueDate,
    daysUntilEstimate: daysBetween(today, estimatedNextDueDate),
    note: `Estimated from your last ${gaps.length + 1} refills (~${averageCycleDays} days per cylinder).`,
  };
}
