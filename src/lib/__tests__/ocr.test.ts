import { describe, expect, it } from 'vitest';
import {
  detectLowContrastFromRgba,
  parseInvoiceText,
  parseNameplateText,
  parseWarrantyCardText,
} from '../ocr';

describe('OCR parsers & faded receipt detector', () => {
  it('parses Indian GST invoice fields accurately', () => {
    const sample = `
      TAX INVOICE
      Reliance Digital Chennai
      GSTIN: 33AABCU9603R1ZM
      Invoice No: RD/2026/08412
      Date: 14/08/2026
      1 Nos Samsung Refrigerator RT28C  ₹24,990.00
      Total GST: 3,812.03
      Grand Total: ₹24,990.00
    `;
    const parsed = parseInvoiceText(sample);
    expect(parsed.needsConfirmation).toBe(true);
    expect(parsed.gstNumber).toBe('33AABCU9603R1ZM');
    expect(parsed.invoiceNumber).toBe('RD/2026/08412');
    expect(parsed.date).toBe('2026-08-14');
    expect(parsed.totalAmount).toBe(24990);
    expect(parsed.gstAmount).toBe(3812.03);
    expect(parsed.seller).toContain('Reliance Digital');
  });

  it('parses appliance nameplate stickers', () => {
    const sticker = `
      LG Electronics
      Model No: US-Q18JNXE
      Serial No: 504INPQ123456
      Rated Input: 1460 W
      230V ~ 50Hz
    `;
    const parsed = parseNameplateText(sticker);
    expect(parsed.brand).toBe('LG');
    expect(parsed.model).toBe('US-Q18JNXE');
    expect(parsed.serialNumber).toBe('504INPQ123456');
    expect(parsed.powerWatts).toBe(1460);
  });

  it('parses warranty card durations and dates', () => {
    const card = `
      Daikin Airconditioning India
      10 years warranty on Inverter Compressor
      Valid from: 01-04-2025
      Valid till: 31-03-2035
    `;
    const parsed = parseWarrantyCardText(card);
    expect(parsed.provider).toBe('Daikin');
    expect(parsed.durationMonths).toBe(120);
    expect(parsed.startDate).toBe('2025-04-01');
    expect(parsed.endDate).toBe('2035-03-31');
  });

  it('detects faded low-contrast thermal receipts', () => {
    const faded = new Uint8ClampedArray(4000);
    for (let i = 0; i < faded.length; i += 4) {
      const v = 195 + ((i / 4) % 10);
      faded[i] = faded[i + 1] = faded[i + 2] = v;
      faded[i + 3] = 255;
    }
    expect(detectLowContrastFromRgba(faded).isLowContrast).toBe(true);

    const crisp = new Uint8ClampedArray(4000);
    for (let i = 0; i < crisp.length; i += 4) {
      const v = (i / 4) % 2 === 0 ? 15 : 245;
      crisp[i] = crisp[i + 1] = crisp[i + 2] = v;
      crisp[i + 3] = 255;
    }
    expect(detectLowContrastFromRgba(crisp).isLowContrast).toBe(false);
  });
});
