import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME } from '../config';
import { sha256Hex } from '../db/crypto';
import type { DocumentAttachment, Item, LocationNode, RentalHandover, Warranty } from '../types';

/**
 * Produces a canonical, deterministic SHA-256 integrity hash over a rental
 * handover record (readings, fixtures, room-by-room condition rows, and
 * confirmation timestamps). Not legal advice.
 */
export async function computeHandoverHash(handover: Omit<RentalHandover, 'sha256Hash'>): Promise<string> {
  const canonical = JSON.stringify({
    id: handover.id,
    propertyId: handover.propertyId,
    kind: handover.kind,
    date: handover.date,
    landlordName: handover.landlordName,
    tenantName: handover.tenantName,
    electricityReading: handover.electricityReading ?? '',
    waterReading: handover.waterReading ?? '',
    gasReading: handover.gasReading ?? '',
    fixtures: [...handover.fixtures].sort(),
    rows: [...handover.rows]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((r) => ({ room: r.room, itemName: r.itemName, condition: r.condition, notes: r.notes ?? '', timestamp: r.timestamp })),
    landlordConfirmedAt: handover.landlordConfirmedAt ?? '',
    tenantConfirmedAt: handover.tenantConfirmedAt ?? '',
  });
  return sha256Hex(canonical);
}

export async function generateHandoverPdf(handover: RentalHandover, propertyName: string): Promise<jsPDF> {
  const hash = handover.sha256Hash || (await computeHandoverHash(handover));
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFontSize(17);
  doc.setTextColor(29, 92, 78);
  doc.text(`${APP_NAME} — Rental ${handover.kind === 'move_in' ? 'Move-In' : 'Move-Out'} Handover`, 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(78, 89, 83);
  doc.text(`Property: ${propertyName} · Date: ${handover.date}`, 40, 66);
  doc.text(`Landlord: ${handover.landlordName} ${handover.landlordConfirmedAt ? `(Confirmed ${handover.landlordConfirmedAt.slice(0, 10)})` : '(Pending)'}`, 40, 82);
  doc.text(`Tenant: ${handover.tenantName} ${handover.tenantConfirmedAt ? `(Confirmed ${handover.tenantConfirmedAt.slice(0, 10)})` : '(Pending)'}`, 40, 98);
  doc.text(`Meters — Elec: ${handover.electricityReading || '-'} | Water: ${handover.waterReading || '-'} | Gas: ${handover.gasReading || '-'}`, 40, 114);

  autoTable(doc, {
    startY: 132,
    head: [['Room', 'Item / Fixture', 'Condition', 'Notes', 'Timestamp']],
    body: handover.rows.map((r) => [r.room, r.itemName, r.condition, r.notes || '-', r.timestamp.slice(0, 16).replace('T', ' ')]),
    headStyles: { fillColor: [29, 92, 78] },
  });

  const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300) + 20;
  doc.setFontSize(8.5);
  doc.setTextColor(78, 89, 83);
  doc.text(`SHA-256 Record Hash: ${hash}`, 40, Math.min(y, 785));
  doc.text('Record generated for mutual documentation only. This is not legal advice.', 40, Math.min(y + 14, 800));
  return doc;
}

export function generateInsurancePackPdf(
  items: Item[],
  locations: LocationNode[],
  warranties: Warranty[],
  documents: DocumentAttachment[],
  mode: 'inventory' | 'loss_claim',
  lossSummary?: string,
): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const activeItems = items.filter((i) => !i.deletedAt);
  const totalEst = activeItems.reduce((s, i) => s + (i.currentEstimatedValue ?? i.price ?? 0) * (i.quantity || 1), 0);

  doc.setFontSize(17);
  doc.setTextColor(29, 92, 78);
  doc.text(`${APP_NAME} — ${mode === 'loss_claim' ? 'Insurance Loss Claim Support Pack' : 'Home Insurance Inventory Pack'}`, 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(78, 89, 83);
  doc.text(`Generated offline: ${new Date().toISOString().slice(0, 10)} · Items: ${activeItems.length} · Est. Value: INR ${totalEst.toLocaleString('en-IN')} (user estimate)`, 40, 66);
  if (mode === 'loss_claim' && lossSummary) {
    doc.text(`Event / Timeline: ${lossSummary}`, 40, 84);
  }

  autoTable(doc, {
    startY: mode === 'loss_claim' && lossSummary ? 102 : 84,
    head: [['Item', 'Location', 'Brand / Model', 'Serial', 'Purchase', 'Docs', 'Est. Value (INR)']],
    body: activeItems.slice(0, 150).map((i) => {
      const docCount = documents.filter((d) => d.itemId === i.id && !d.deletedAt).length;
      const wCount = warranties.filter((w) => w.itemId === i.id && !w.deletedAt).length;
      return [
        i.name,
        locMap.get(i.locationId) || '-',
        `${i.brand} ${i.model}`.trim() || '-',
        i.serialNumber || '-',
        i.purchaseDate || '-',
        `${docCount} file / ${wCount} war`,
        String((i.currentEstimatedValue ?? i.price ?? 0) * (i.quantity || 1)),
      ];
    }),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [29, 92, 78] },
  });

  const y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300) + 18;
  doc.setFontSize(8.5);
  doc.setTextColor(111, 122, 116);
  doc.text('Values are user-entered estimates. Insurer acceptance depends on policy terms and independent proof.', 40, Math.min(y, 800));
  return doc;
}
