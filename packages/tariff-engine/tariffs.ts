import type { TariffProfile } from './types';

/**
 * Consumer-payable slab profiles. Always note the user should verify against
 * their official utility bill (TNERC/TNPDCL or state DISCOM).
 */
export const BUILTIN_TARIFFS: Record<'TN_LT_IA' | 'TN_LT_V', TariffProfile> = {
  TN_LT_IA: {
    code: 'TN_LT_IA',
    name: 'Tamil Nadu Domestic (LT-IA)',
    nameTa: 'தமிழ்நாடு வீட்டு மின் இணைப்பு (LT-IA)',
    billingCycleDays: 60,
    sourceNote: 'GoTN subsidy-absorbed domestic payable slabs (reference verified 2026-12-15; verify on your bill).',
    lastVerifiedDate: '2026-12-15',
    schedules: [
      {
        label: 'Up to 500 units bi-monthly (200 free)',
        labelTa: '500 யூனிட் வரை (200 இலவசம்)',
        maxUnitsInclusive: 500,
        slabs: [
          { fromUnit: 1, toUnit: 200, ratePerUnit: 0 },
          { fromUnit: 201, toUnit: 400, ratePerUnit: 4.7 },
          { fromUnit: 401, toUnit: 500, ratePerUnit: 6.3 },
        ],
      },
      {
        label: 'Above 500 units bi-monthly (100 free)',
        labelTa: '500 யூனிட்டுக்கு மேல் (100 இலவசம்)',
        maxUnitsInclusive: null,
        minUnitsExclusive: 500,
        slabs: [
          { fromUnit: 1, toUnit: 100, ratePerUnit: 0 },
          { fromUnit: 101, toUnit: 400, ratePerUnit: 4.7 },
          { fromUnit: 401, toUnit: 500, ratePerUnit: 6.3 },
          { fromUnit: 501, toUnit: 600, ratePerUnit: 8.4 },
          { fromUnit: 601, toUnit: 800, ratePerUnit: 9.45 },
          { fromUnit: 801, toUnit: 1000, ratePerUnit: 10.5 },
          { fromUnit: 1001, toUnit: null, ratePerUnit: 11.55 },
        ],
      },
    ],
  },
  TN_LT_V: {
    code: 'TN_LT_V',
    name: 'Tamil Nadu Commercial (LT-V)',
    nameTa: 'தமிழ்நாடு வணிக மின் இணைப்பு (LT-V)',
    billingCycleDays: 60,
    sourceNote: 'TNERC LT-V reference slabs (CPI 3.48% update 2026; verify on your bill).',
    lastVerifiedDate: '2026-12-15',
    schedules: [
      {
        label: 'General Commercial (bi-monthly)',
        labelTa: 'பொது வணிகம்',
        maxUnitsInclusive: null,
        fixedChargePerKwBiMonthly: 228,
        slabs: [
          { fromUnit: 1, toUnit: 100, ratePerUnit: 6.9 },
          { fromUnit: 101, toUnit: null, ratePerUnit: 10.8 },
        ],
      },
    ],
  },
};
