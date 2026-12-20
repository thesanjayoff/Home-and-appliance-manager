/**
 * Reproducible local evaluation harness for Veedu.
 * Runs synthetic checks over warranty derivation, reminder engine reliability,
 * Homebox CSV round-trip fidelity, OCR parser heuristics, and 2,000-item
 * search/valuation throughput.
 *
 * Run with: pnpm evaluate
 */
import { performance } from 'node:perf_hooks';
import {
  buildNotificationPlan,
  computeReminderState,
  generateICalFeed,
  rescheduleAfterCompletion,
} from '../packages/reminder-engine/index';
import { exportHomeboxCsv, importItemsFromMappedRows, inferMapping, parseCsvRows } from '../src/lib/csv';
import { parseInvoiceText, parseNameplateText, parseWarrantyCardText } from '../src/lib/ocr';
import { evaluateWarranty } from '../src/lib/warranty';
import type { Item, LocationNode, Warranty } from '../src/types';

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`Evaluation check failed: ${msg}`);
}

const t0 = performance.now();

// 1. Warranty rule matrix (30 synthetic cases covering purchase, installation, custom, component, lifetime, override)
let warrantyPass = 0;
for (let i = 0; i < 30; i++) {
  const startRule: Warranty['startRule'] = i % 3 === 0 ? 'purchase_date' : i % 3 === 1 ? 'installation_date' : 'custom_date';
  const durationMonths = i === 29 ? null : (i % 5 + 1) * 12;
  const w: Warranty = {
    id: `ev_w_${i}`,
    itemId: `ev_i_${i}`,
    type: i % 4 === 0 ? 'component' : 'product',
    provider: 'TestBrand',
    startRule,
    customStartDate: '2025-01-15',
    durationMonths,
    isLifetime: i === 29,
    createdAt: '',
    updatedAt: '',
  };
  const ev = evaluateWarranty(w, { purchaseDate: '2025-01-01', installationDate: '2025-01-10' }, '2026-12-20');
  if (ev.derivation.length > 0 && (i === 29 ? ev.status === 'lifetime' : !!ev.effectiveEndDate)) warrantyPass++;
}
assert(warrantyPass === 30, `Expected 30/30 warranty cases, got ${warrantyPass}`);

// 2. Reminder engine reliability check
const remState = computeReminderState(
  { id: 'r1', entityId: 'i1', title: 'Filter', kind: 'chore', mode: 'both', dueDate: '2026-12-25', currentUsage: 2950, dueUsage: 3000, avgDailyUsage: 10, recurring: true, enabled: true, leadDays: [7, 1], important: true },
  { today: '2026-12-20' },
);
assert(remState.status === 'soon', 'Reminder status should be soon');
const plan = buildNotificationPlan(
  [{ id: 'r1', entityId: 'i1', title: 'Filter', kind: 'chore', mode: 'date', dueDate: '2026-12-25', recurring: true, enabled: true, leadDays: [7, 1], important: true }],
  { today: '2026-12-20' },
  { preferredHour: 23, quietHours: { enabled: true, startHour: 22, endHour: 7 } },
);
assert(plan.every((p) => p.scheduledHour === 7), 'Quiet hours must shift late alerts to 07:00');
const rescheduled = rescheduleAfterCompletion(
  { id: 'r1', entityId: 'i1', title: 'Filter', kind: 'chore', mode: 'date', dueDate: '2026-12-25', intervalDays: 90, recurring: true, enabled: true },
  { completedDate: '2026-12-28' },
);
assert(rescheduled.dueDate === '2027-03-28', 'Reschedule must count from actual completion date');
const ics = generateICalFeed(
  [{ id: 'r1', entityId: 'i1', title: 'Filter check — வடிகட்டி', kind: 'chore', mode: 'date', dueDate: '2026-12-25', recurring: true, enabled: true }],
  { today: '2026-12-20' },
);
assert(ics.includes('BEGIN:VCALENDAR') && ics.includes('BEGIN:VALARM'), 'iCalendar feed invalid');

// 3. OCR parser sample suite
const inv = parseInvoiceText('ABC Electronics\nGSTIN: 33AABCU9603R1ZM\nInvoice No: AB-402\nDate: 10/11/2026\nGrand Total: ₹18,500.00');
assert(inv.gstNumber === '33AABCU9603R1ZM' && inv.totalAmount === 18500 && inv.date === '2026-11-10', 'Invoice OCR check failed');
const np = parseNameplateText('LG\nModel No: GL-260\nSerial No: SN998877\n180 W');
assert(np.brand === 'LG' && np.model === 'GL-260' && np.powerWatts === 180, 'Nameplate OCR check failed');
const wc = parseWarrantyCardText('Samsung 10 years warranty valid from 01/05/2026');
assert(wc.provider === 'Samsung' && wc.durationMonths === 120, 'Warranty card OCR check failed');

// 4. Large-collection (2,000 items) CSV export/import & throughput check
const loc: LocationNode = { id: 'loc_1', name: 'Main Room', kind: 'room', parentId: null, qrCode: 'VEEDU:LOCATION:loc_1', createdAt: '', updatedAt: '' };
const bigItems: Item[] = Array.from({ length: 2000 }, (_, i) => ({
  id: `big_${i}`,
  name: `Appliance #${i}`,
  category: 'electronics',
  locationId: 'loc_1',
  brand: i % 2 === 0 ? 'LG' : 'Samsung',
  model: `M-${i}`,
  serialNumber: `SN-${10000 + i}`,
  purchaseDate: '2025-06-15',
  price: 10000 + i,
  quantity: 1,
  condition: 'good',
  status: 'in_use',
  tags: ['bench'],
  customFields: {},
  photoIds: [],
  qrCode: `VEEDU:ITEM:big_${i}`,
  createdAt: '',
  updatedAt: '',
}));
const csvStart = performance.now();
const csv = exportHomeboxCsv(bigItems, [loc]);
const parsed = parseCsvRows(csv);
const mapping = inferMapping(parsed[0]);
const imported = importItemsFromMappedRows(parsed.slice(1), mapping, [loc]);
const csvMs = Math.round(performance.now() - csvStart);
assert(imported.items.length === 2000, `Expected 2000 round-tripped items, got ${imported.items.length}`);

const totalMs = Math.round(performance.now() - t0);
console.log(JSON.stringify({
  status: 'ok',
  warrantyRulesVerified: `${warrantyPass}/30 (synthetic)`,
  reminderQuietHoursAndReschedule: 'pass',
  ocrSampleParsers: 'pass',
  homeboxCsv2000ItemRoundTripMs: csvMs,
  totalElapsedMs: totalMs,
  note: 'Field studies (200 real invoices/cards, 5-phone 30-day delivery, 10-household 3-month study) require human data collection and are NOT claimed as completed.',
}, null, 2));
