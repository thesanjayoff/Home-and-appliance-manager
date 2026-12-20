import { describe, expect, it } from 'vitest';
import type { Item, Warranty } from '../../types';
import { buildExpiryTimeline, evaluateWarranty, getCoverageToday } from '../warranty';

const sampleItem: Pick<Item, 'id' | 'name' | 'purchaseDate' | 'installationDate'> = {
  id: 'it_ac',
  name: 'LG 1.5T Dual Inverter AC',
  purchaseDate: '2025-03-10',
  installationDate: '2025-03-18',
};

const baseWarranty: Warranty = {
  id: 'w_1',
  itemId: 'it_ac',
  type: 'product',
  provider: 'LG Electronics India',
  startRule: 'installation_date',
  durationMonths: 12,
  createdAt: '2025-03-18',
  updatedAt: '2025-03-18',
};

describe('warranty engine', () => {
  it('derives end date from installation date when specified', () => {
    const ev = evaluateWarranty(baseWarranty, sampleItem, '2026-01-10');
    expect(ev.startDate).toBe('2025-03-18');
    expect(ev.computedEndDate).toBe('2026-03-18');
    expect(ev.status).toBe('expiring_soon');
    expect(ev.derivation).toContain('Installation date (2025-03-18) + 1 yr = 2026-03-18');
  });

  it('handles component warranties and purchase date start rule', () => {
    const comp: Warranty = {
      ...baseWarranty,
      id: 'w_comp',
      type: 'component',
      componentName: 'Compressor',
      startRule: 'purchase_date',
      durationMonths: 120,
    };
    const ev = evaluateWarranty(comp, sampleItem, '2026-12-20');
    expect(ev.computedEndDate).toBe('2035-03-10');
    expect(ev.status).toBe('active');
  });

  it('supports manual override with reason and flags derivation', () => {
    const overridden: Warranty = {
      ...baseWarranty,
      manualEndDateOverride: '2026-04-30',
      overrideReason: 'Goodwill extension letter',
    };
    const ev = evaluateWarranty(overridden, sampleItem, '2026-03-20');
    expect(ev.overridden).toBe(true);
    expect(ev.effectiveEndDate).toBe('2026-04-30');
    expect(ev.derivation).toContain('Goodwill extension letter');
  });

  it('handles lifetime and expired warranties honestly with disclaimers', () => {
    const lifetime: Warranty = { ...baseWarranty, id: 'w_lt', isLifetime: true, durationMonths: null };
    expect(evaluateWarranty(lifetime, sampleItem, '2026-12-20').status).toBe('lifetime');
    expect(evaluateWarranty(baseWarranty, sampleItem, '2026-12-20').status).toBe('expired');
    const summary = getCoverageToday(sampleItem as Item, [baseWarranty, lifetime], '2026-12-20');
    expect(summary.active).toHaveLength(1);
    expect(summary.expired).toHaveLength(1);
    expect(summary.disclaimer).toContain('Confirm');
  });

  it('buckets upcoming expiries into 30/90/365 days and monthly summaries', () => {
    const w30: Warranty = { ...baseWarranty, id: 'w30', startRule: 'custom_date', customStartDate: '2026-01-05', durationMonths: 12 };
    const w90: Warranty = { ...baseWarranty, id: 'w90', startRule: 'custom_date', customStartDate: '2026-02-20', durationMonths: 12 };
    const w365: Warranty = { ...baseWarranty, id: 'w365', startRule: 'custom_date', customStartDate: '2026-07-01', durationMonths: 12 };
    const tl = buildExpiryTimeline([sampleItem as Item], [w30, w90, w365], [], '2026-12-20');
    expect(tl.next30).toHaveLength(1);
    expect(tl.next90).toHaveLength(1);
    expect(tl.next365).toHaveLength(1);
    expect(tl.byMonth.length).toBeGreaterThanOrEqual(3);
  });
});
