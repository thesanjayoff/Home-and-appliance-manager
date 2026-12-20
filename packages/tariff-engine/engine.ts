import { BUILTIN_TARIFFS } from './tariffs';
import type { ApplianceEnergyEstimate, BillEstimate, TariffCode } from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function estimateBill(input: {
  units: number;
  code?: TariffCode;
  connectedLoadKw?: number;
  customFlatRatePerUnit?: number;
}): BillEstimate {
  const code = input.code ?? 'TN_LT_IA';
  const units = Math.max(0, Math.round(input.units));

  if (code === 'CUSTOM_FLAT') {
    const rate = Math.max(0, input.customFlatRatePerUnit ?? 7.5);
    const energyCharge = round2(units * rate);
    return {
      code,
      units,
      scheduleLabel: `Custom flat rate (₹${rate.toFixed(2)}/unit)`,
      energyCharge,
      fixedCharge: 0,
      totalPayable: Math.round(energyCharge),
      effectiveRatePerUnit: units > 0 ? round2(energyCharge / units) : rate,
      sourceNote: 'User-entered flat electricity rate.',
    };
  }

  const profile = BUILTIN_TARIFFS[code];
  const schedule =
    profile.schedules.find(
      (s) =>
        (s.maxUnitsInclusive === null || units <= s.maxUnitsInclusive) &&
        (s.minUnitsExclusive === undefined || units > s.minUnitsExclusive),
    ) ?? profile.schedules[profile.schedules.length - 1];

  let energyCharge = 0;
  for (const slab of schedule.slabs) {
    if (units < slab.fromUnit) break;
    const upper = slab.toUnit === null ? units : Math.min(units, slab.toUnit);
    const count = Math.max(0, upper - slab.fromUnit + 1);
    energyCharge += count * slab.ratePerUnit;
  }
  energyCharge = round2(energyCharge);
  const fixedCharge = round2((input.connectedLoadKw ?? 2) * (schedule.fixedChargePerKwBiMonthly ?? 0));
  const totalPayable = Math.round(energyCharge + fixedCharge);

  return {
    code,
    units,
    scheduleLabel: schedule.label,
    energyCharge,
    fixedCharge,
    totalPayable,
    effectiveRatePerUnit: units > 0 ? round2(totalPayable / units) : 0,
    sourceNote: profile.sourceNote,
  };
}

/**
 * Estimates an appliance's energy use and annual running cost from rated watts and
 * user-entered daily usage hours. Never claims measured consumption.
 */
export function estimateApplianceEnergy(input: {
  powerWatts: number;
  dailyHours: number;
  code?: TariffCode;
  customFlatRatePerUnit?: number;
  /** Marginal or average rate basis when estimating a single appliance on slab tariff. */
  householdBaselineBiMonthlyUnits?: number;
}): ApplianceEnergyEstimate {
  const watts = Math.max(0, input.powerWatts);
  const hours = Math.max(0, Math.min(24, input.dailyHours));
  const dailyKwh = round2((watts * hours) / 1000);
  const biMonthlyKwh = round2(dailyKwh * 60);
  const annualKwh = round2(dailyKwh * 365);
  const code = input.code ?? 'TN_LT_IA';

  let rateUsedPerKwh = input.customFlatRatePerUnit ?? 7.5;
  let tariffLabel = `Custom ₹${rateUsedPerKwh.toFixed(2)}/kWh`;

  if (code !== 'CUSTOM_FLAT') {
    const base = input.householdBaselineBiMonthlyUnits ?? 450;
    const without = estimateBill({ units: base, code });
    const withApp = estimateBill({ units: base + biMonthlyKwh, code });
    const delta = withApp.totalPayable - without.totalPayable;
    rateUsedPerKwh = biMonthlyKwh > 0 ? round2(delta / biMonthlyKwh) : 0;
    tariffLabel = `${BUILTIN_TARIFFS[code].name} marginal (baseline ${base} units/2 mo)`;
  }

  return {
    powerWatts: watts,
    dailyHours: hours,
    dailyKwh,
    biMonthlyKwh,
    annualKwh,
    estimatedAnnualCost: Math.round(annualKwh * rateUsedPerKwh),
    rateUsedPerKwh,
    tariffLabel,
    disclaimer: 'Estimate based on rated watts and entered hours, not measured meter consumption.',
  };
}
