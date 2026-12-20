import { describe, expect, it } from 'vitest';
import type { AmcContract, Item, ServiceLog, Warranty } from '../../types';
import { buildClaimKitText } from '../claimKit';
import { detectRepeatFailure, evaluateAmcContract } from '../service';

describe('AMC, repeat failure, and claim kit', () => {
  it('flags AMC contracts with fewer delivered visits than expected to date', () => {
    const amc: AmcContract = {
      id: 'amc_1',
      vendorName: 'CoolCare HVAC',
      itemIds: ['it_ac'],
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      fee: 4500,
      visitsPromisedPerYear: 4,
      visits: [{ id: 'v1', date: '2026-03-10', completed: true }],
      scheduledVisitDates: ['2026-12-28'],
      leadDays: [30, 7],
      createdAt: '2026-01-01',
      updatedAt: '2026-03-10',
    };
    const res = evaluateAmcContract(amc, '2026-12-20');
    expect(res.visitsDelivered).toBe(1);
    expect(res.hasMissedVisits).toBe(true);
    expect(res.visitsBehind).toBeGreaterThanOrEqual(2);
    expect(res.nextScheduledVisit).toBe('2026-12-28');
  });

  it('detects repeated failures calmly with cumulative repair cost', () => {
    const logs: ServiceLog[] = [
      { id: 's1', itemId: 'it_wm', complaintDate: '2026-09-01', channel: 'app', costPaid: 1800, wasCharged: true, outcome: 'resolved', visitDates: [], photoIds: [], createdAt: '', updatedAt: '' },
      { id: 's2', itemId: 'it_wm', complaintDate: '2026-10-15', channel: 'phone', costPaid: 2400, wasCharged: true, outcome: 'partially_resolved', visitDates: [], photoIds: [], createdAt: '', updatedAt: '' },
      { id: 's3', itemId: 'it_wm', complaintDate: '2026-12-05', channel: 'phone', costPaid: 900, wasCharged: true, outcome: 'pending', visitDates: [], photoIds: [], createdAt: '', updatedAt: '' },
    ];
    const report = detectRepeatFailure('it_wm', logs, '2026-12-20');
    expect(report.isRepeatedFailure).toBe(true);
    expect(report.recentRepairCount).toBe(3);
    expect(report.cumulativeRepairCost).toBe(5100);
  });

  it('builds bilingual claim kits with WhatsApp and mailto links and disclaimer', () => {
    const item: Item = {
      id: 'it_1',
      name: 'Samsung Fridge',
      category: 'kitchen',
      locationId: 'loc_1',
      brand: 'Samsung',
      model: 'RT28C',
      serialNumber: 'SNG123456',
      purchaseDate: '2025-05-01',
      quantity: 1,
      condition: 'good',
      status: 'in_use',
      tags: [],
      customFields: {},
      photoIds: [],
      qrCode: 'VEEDU:ITEM:it_1',
      createdAt: '',
      updatedAt: '',
    };
    const w: Warranty = {
      id: 'w_1',
      itemId: 'it_1',
      type: 'component',
      componentName: 'Compressor',
      provider: 'Samsung India',
      startRule: 'purchase_date',
      durationMonths: 120,
      createdAt: '',
      updatedAt: '',
    };
    const taKit = buildClaimKitText({
      item,
      warranties: [w],
      serviceLogs: [],
      documents: [],
      brandContact: { id: 'b1', brand: 'Samsung', whatsapp: '91180040726786', lastVerifiedDate: '2026-12-01', createdAt: '', updatedAt: '' },
      faultDescription: 'Not cooling properly',
      customerName: 'Karthik',
      lang: 'ta',
      today: '2026-12-20',
    });
    expect(taKit.coverMessage).toContain('வணக்கம்');
    expect(taKit.coverMessage).toContain('SNG123456');
    expect(taKit.whatsappUrl).toContain('https://wa.me/91180040726786');
    expect(taKit.disclaimer).toContain('உறுதிப்படுத்தவும்');
  });
});
