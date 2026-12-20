import * as XLSX from 'xlsx';
import { randomId } from '../db/crypto';
import type { Item, ItemCategory, LocationNode } from '../types';
import { buildQrPayload } from './qr';
import { csvSafeCell, sanitizeText } from './security';

const HOMEBOX_HEADERS = [
  'HB.location',
  'HB.labels',
  'HB.asset_id',
  'HB.name',
  'HB.description',
  'HB.quantity',
  'HB.manufacturer',
  'HB.model_number',
  'HB.serial_number',
  'HB.purchase_price',
  'HB.purchase_from',
  'HB.purchase_time',
  'HB.notes',
];

function escapeCsvField(v: unknown): string {
  const safe = csvSafeCell(v);
  if (/[",\n\r]/.test(safe)) return `"${safe.replaceAll('"', '""')}"`;
  return safe;
}

export function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

export function exportHomeboxCsv(items: Item[], locations: LocationNode[]): string {
  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const lines = [HOMEBOX_HEADERS.join(',')];
  for (const item of items.filter((i) => !i.deletedAt)) {
    const values = [
      locMap.get(item.locationId) || 'Home',
      [item.category, ...item.tags].join('; '),
      item.id,
      item.name,
      item.nameTa || '',
      item.quantity || 1,
      item.brand || '',
      item.model || '',
      item.serialNumber || '',
      item.price ?? '',
      item.seller || '',
      item.purchaseDate || '',
      item.notes || '',
    ];
    lines.push(values.map(escapeCsvField).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export interface CsvFieldMapping {
  name: number;
  brand?: number;
  model?: number;
  serialNumber?: number;
  location?: number;
  category?: number;
  price?: number;
  seller?: number;
  purchaseDate?: number;
  quantity?: number;
  notes?: number;
  tags?: number;
}

const VALID_CATEGORIES = new Set<ItemCategory>([
  'kitchen', 'cooling_heating', 'electronics', 'furniture', 'tools',
  'vehicle_accessories', 'jewellery_valuables', 'documents', 'consumables',
]);

export function inferMapping(headers: string[]): CsvFieldMapping {
  const idx = (patterns: RegExp[]) => headers.findIndex((h) => patterns.some((p) => p.test(h.trim())));
  const find = (patterns: RegExp[]) => {
    const i = idx(patterns);
    return i >= 0 ? i : undefined;
  };
  return {
    name: Math.max(0, idx([/^hb\.name$/i, /^name$/i, /item/i, /title/i])),
    brand: find([/manufacturer/i, /brand/i, /make/i]),
    model: find([/model/i]),
    serialNumber: find([/serial/i, /s\/n/i]),
    location: find([/location/i, /room/i]),
    category: find([/category/i, /labels?/i, /type/i]),
    price: find([/price/i, /cost/i, /amount/i, /value/i]),
    seller: find([/purchase_from/i, /seller/i, /store/i, /vendor/i]),
    purchaseDate: find([/purchase_time/i, /purchase.*date/i, /^date$/i]),
    quantity: find([/qty/i, /quantity/i]),
    notes: find([/notes?/i, /desc/i]),
    tags: find([/tags?/i, /labels?/i]),
  };
}

export function importItemsFromMappedRows(
  rows: string[][],
  mapping: CsvFieldMapping,
  existingLocations: LocationNode[],
): { items: Item[]; newLocations: LocationNode[] } {
  const now = new Date().toISOString();
  const locByName = new Map(existingLocations.map((l) => [l.name.toLowerCase(), l]));
  const newLocations: LocationNode[] = [];
  const items: Item[] = [];

  for (const row of rows) {
    const rawName = sanitizeText(row[mapping.name], 140);
    if (!rawName) continue;

    const locName = mapping.location != null ? sanitizeText(row[mapping.location], 80) : '';
    let location = locName ? locByName.get(locName.toLowerCase()) : existingLocations[0];
    if (!location) {
      const id = randomId('loc');
      location = {
        id,
        name: locName || 'Imported Room',
        kind: 'room',
        parentId: existingLocations.find((l) => l.kind === 'property')?.id ?? null,
        qrCode: buildQrPayload('location', id),
        createdAt: now,
        updatedAt: now,
      };
      locByName.set(location.name.toLowerCase(), location);
      newLocations.push(location);
    }

    const rawLabel = mapping.category != null ? sanitizeText(row[mapping.category], 120) : '';
    const firstTag = rawLabel.split(/[;,]/)[0]?.trim().toLowerCase() as ItemCategory;
    const category: ItemCategory = VALID_CATEGORIES.has(firstTag) ? firstTag : 'electronics';

    const priceRaw = mapping.price != null ? Number(String(row[mapping.price] || '').replace(/[₹,\s]/g, '')) : NaN;
    const qtyRaw = mapping.quantity != null ? Number(row[mapping.quantity]) : 1;
    const rawTags = mapping.tags != null ? (row[mapping.tags] || '').split(/[;,]/).map((t) => sanitizeText(t, 40)).filter(Boolean) : [];
    const dateRaw = mapping.purchaseDate != null ? (row[mapping.purchaseDate] || '').slice(0, 10) : '';

    const id = randomId('it');
    items.push({
      id,
      name: rawName,
      category,
      locationId: location.id,
      brand: mapping.brand != null ? sanitizeText(row[mapping.brand], 80) : '',
      model: mapping.model != null ? sanitizeText(row[mapping.model], 80) : '',
      serialNumber: mapping.serialNumber != null ? sanitizeText(row[mapping.serialNumber], 80) : '',
      purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : undefined,
      seller: mapping.seller != null ? sanitizeText(row[mapping.seller], 80) : undefined,
      price: Number.isFinite(priceRaw) && priceRaw >= 0 ? priceRaw : undefined,
      quantity: Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 1,
      condition: 'good',
      status: 'in_use',
      tags: rawTags.filter((t) => t !== category),
      notes: mapping.notes != null ? sanitizeText(row[mapping.notes], 500) : undefined,
      customFields: {},
      photoIds: [],
      qrCode: buildQrPayload('item', id),
      createdAt: now,
      updatedAt: now,
    });
  }

  return { items, newLocations };
}

export function exportItemsToXlsxBytes(items: Item[], locations: LocationNode[]): Uint8Array {
  const locMap = new Map(locations.map((l) => [l.id, l.name]));
  const sheetRows = items
    .filter((i) => !i.deletedAt)
    .map((i) => ({
      Name: csvSafeCell(i.name),
      Category: i.category,
      Location: csvSafeCell(locMap.get(i.locationId) || ''),
      Brand: csvSafeCell(i.brand),
      Model: csvSafeCell(i.model),
      Serial: csvSafeCell(i.serialNumber),
      PurchaseDate: i.purchaseDate || '',
      PriceINR: i.price ?? '',
      EstValueINR: i.currentEstimatedValue ?? '',
      Seller: csvSafeCell(i.seller || ''),
      Quantity: i.quantity,
      Status: i.status,
      Notes: csvSafeCell(i.notes || ''),
    }));
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheetRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Items');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(buf);
}

export function parseXlsxRows(bytes: ArrayBuffer): string[][] {
  const wb = XLSX.read(bytes, { type: 'array' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) return [];
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false });
  return rows.map((r) => r.map((c) => (c == null ? '' : String(c))));
}
