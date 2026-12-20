import { describe, expect, it } from 'vitest';
import { estimateApplianceEnergy, estimateBill } from './index';

describe('@veedu/tariff-engine', () => {
  it('computes TN domestic LT-IA slabs up to 500 units (200 free)', () => {
    const res = estimateBill({ units: 450, code: 'TN_LT_IA' });
    // 200 @ 0 + 200 @ 4.70 + 50 @ 6.30 = 940 + 315 = 1255
    expect(res.totalPayable).toBe(1255);
  });

  it('computes TN domestic LT-IA slabs above 500 units (100 free)', () => {
    const res = estimateBill({ units: 600, code: 'TN_LT_IA' });
    // 100 @ 0 + 300 @ 4.70 (1410) + 100 @ 6.30 (630) + 100 @ 8.40 (840) = 2880
    expect(res.totalPayable).toBe(2880);
  });

  it('supports custom flat rate and estimates appliance running cost transparently', () => {
    const flat = estimateApplianceEnergy({
      powerWatts: 1500,
      dailyHours: 4,
      code: 'CUSTOM_FLAT',
      customFlatRatePerUnit: 8,
    });
    expect(flat.dailyKwh).toBe(6);
    expect(flat.annualKwh).toBe(2190);
    expect(flat.estimatedAnnualCost).toBe(17520);
    expect(flat.disclaimer).toContain('not measured');
  });

  it('computes marginal slab running cost for Tamil Nadu domestic appliances', () => {
    const ac = estimateApplianceEnergy({
      powerWatts: 1500,
      dailyHours: 6,
      code: 'TN_LT_IA',
      householdBaselineBiMonthlyUnits: 450,
    });
    expect(ac.annualKwh).toBe(3285);
    expect(ac.estimatedAnnualCost).toBeGreaterThan(0);
    expect(ac.rateUsedPerKwh).toBeGreaterThan(4);
  });
});
