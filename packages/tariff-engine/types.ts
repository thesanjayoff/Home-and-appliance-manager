export type TariffCode = 'TN_LT_IA' | 'TN_LT_V' | 'CUSTOM_FLAT';

export interface TariffSlab {
  fromUnit: number;
  toUnit: number | null;
  ratePerUnit: number;
}

export interface TariffSchedule {
  label: string;
  labelTa: string;
  maxUnitsInclusive: number | null;
  minUnitsExclusive?: number;
  slabs: TariffSlab[];
  fixedChargePerKwBiMonthly?: number;
}

export interface TariffProfile {
  code: TariffCode;
  name: string;
  nameTa: string;
  billingCycleDays: number;
  sourceNote: string;
  lastVerifiedDate: string;
  schedules: TariffSchedule[];
}

export interface BillEstimate {
  code: TariffCode;
  units: number;
  scheduleLabel: string;
  energyCharge: number;
  fixedCharge: number;
  totalPayable: number;
  effectiveRatePerUnit: number;
  sourceNote: string;
}

export interface ApplianceEnergyEstimate {
  powerWatts: number;
  dailyHours: number;
  dailyKwh: number;
  biMonthlyKwh: number;
  annualKwh: number;
  estimatedAnnualCost: number;
  rateUsedPerKwh: number;
  tariffLabel: string;
  disclaimer: string;
}
