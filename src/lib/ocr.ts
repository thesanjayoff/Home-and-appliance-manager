import { APP_CONFIG } from '../config';

export interface ParsedInvoiceFields {
  seller?: string;
  invoiceNumber?: string;
  date?: string;
  totalAmount?: number;
  gstAmount?: number;
  gstNumber?: string;
  lineItems: string[];
  rawText: string;
  needsConfirmation: true;
}

export interface ParsedNameplateFields {
  brand?: string;
  model?: string;
  serialNumber?: string;
  powerWatts?: number;
  voltage?: string;
  rawText: string;
  needsConfirmation: true;
}

export interface ParsedWarrantyFields {
  provider?: string;
  durationMonths?: number;
  startDate?: string;
  endDate?: string;
  termsExcerpt?: string;
  rawText: string;
  needsConfirmation: true;
}

const KNOWN_BRANDS = [
  'LG', 'Samsung', 'Whirlpool', 'Bosch', 'IFB', 'Voltas', 'Daikin', 'Blue Star',
  'Carrier', 'Hitachi', 'Godrej', 'Haier', 'Panasonic', 'Sony', 'Philips', 'Prestige',
  'Butterfly', 'Preethi', 'Havells', 'Crompton', 'Bajaj', 'Kent', 'Aquaguard', 'Eureka Forbes',
  'Livpure', 'AO Smith', 'Racold', 'V-Guard', 'Luminous', 'Exide', 'Microtek', 'Dyson', 'Xiaomi', 'OnePlus', 'Apple', 'Dell', 'HP', 'Lenovo', 'Asus',
];

function normalizeDateCandidate(raw: string): string | undefined {
  const mIso = raw.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (mIso) {
    return `${mIso[1]}-${mIso[2].padStart(2, '0')}-${mIso[3].padStart(2, '0')}`;
  }
  const mDmy = raw.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (mDmy) {
    let year = Number(mDmy[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const month = Number(mDmy[2]);
    const day = Number(mDmy[1]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return undefined;
}

function parseIndianNumber(raw: string): number | undefined {
  const clean = raw.replace(/[,₹\s]/g, '').replace(/Rs\.?/gi, '');
  const val = Number.parseFloat(clean);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : undefined;
}

/** Parses Indian GST invoice OCR text into candidate fields (ALWAYS requires user confirmation). */
export function parseInvoiceText(text: string): ParsedInvoiceFields {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const gstMatch = text.match(/\b(\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])\b/i);
  const invMatch = text.match(/(?:invoice\s*(?:no|num|number|#)|bill\s*(?:no|num|#)|inv\.?\s*no\.?)[ \t]*[:#-]?[ \t]*([A-Z0-9][A-Z0-9/-]{2,28})/i);

  let date: string | undefined;
  const dateLineMatch = text.match(/(?:date|dated|inv\s*dt)\s*[:.-]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i);
  if (dateLineMatch) date = normalizeDateCandidate(dateLineMatch[1]);
  if (!date) {
    const anyDate = text.match(/\b(\d{1,2}[-/.]\d{1,2}[-/.]20\d{2})\b/);
    if (anyDate) date = normalizeDateCandidate(anyDate[1]);
  }

  let totalAmount: number | undefined;
  const totalMatch = text.match(/(?:grand\s*total|net\s*total|total\s*payable|invoice\s*total|total\s*amount|total)\s*[:=-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+\.?\d{0,2})/i);
  if (totalMatch) totalAmount = parseIndianNumber(totalMatch[1]);

  let gstAmount: number | undefined;
  const gstAmtMatch = text.match(/(?:total\s*gst|gst\s*amount|igst|cgst\s*\+\s*sgst|tax\s*amount)\s*[:=-]?\s*(?:rs\.?|inr|₹)?\s*([\d,]+\.?\d{0,2})/i);
  if (gstAmtMatch) gstAmount = parseIndianNumber(gstAmtMatch[1]);

  const seller = lines.find((l) => !/^tax invoice|^invoice|^bill|^date|^gstin/i.test(l) && l.length >= 3);
  const lineItems = lines.filter((l) => /\d+/.test(l) && /₹|rs\.?|qty|pcs|nos|\d+\.\d{2}/i.test(l) && !/total|gst|cgst|sgst|igst|date/i.test(l)).slice(0, 8);

  return {
    seller: seller?.slice(0, 80),
    invoiceNumber: invMatch?.[1]?.trim(),
    date,
    totalAmount,
    gstAmount,
    gstNumber: gstMatch?.[1]?.toUpperCase(),
    lineItems,
    rawText: text,
    needsConfirmation: true,
  };
}

/** Parses appliance nameplate / rating sticker OCR text. */
export function parseNameplateText(text: string): ParsedNameplateFields {
  const upper = text.toUpperCase();
  const brand = KNOWN_BRANDS.find((b) => upper.includes(b.toUpperCase()));
  const modelMatch = text.match(/(?:model(?:\s*no\.?|\s*number)?|mod\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/_-]{2,26})/i);
  const serialMatch = text.match(/(?:serial(?:\s*no\.?|\s*number)?|s\/n|sr\.?\s*no\.?)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/_-]{4,28})/i);
  const wattsMatch = text.match(/(\d{2,5}(?:\.\d+)?)\s*(?:w|watts)\b/i);
  const voltMatch = text.match(/(\d{2,3}\s*v(?:\s*~\s*\d{2}\s*hz)?)/i);

  return {
    brand,
    model: modelMatch?.[1]?.trim(),
    serialNumber: serialMatch?.[1]?.trim(),
    powerWatts: wattsMatch ? Math.round(Number(wattsMatch[1])) : undefined,
    voltage: voltMatch?.[1]?.trim(),
    rawText: text,
    needsConfirmation: true,
  };
}

/** Parses warranty card OCR text for period/dates/terms. */
export function parseWarrantyCardText(text: string): ParsedWarrantyFields {
  const upper = text.toUpperCase();
  const provider = KNOWN_BRANDS.find((b) => upper.includes(b.toUpperCase()));
  const yrMatch = text.match(/(\d{1,2})\s*(?:year|years|yr|yrs)\s*(?:warranty|guarantee)?/i);
  const moMatch = text.match(/(\d{1,3})\s*(?:month|months|mo)\s*(?:warranty|guarantee)?/i);
  const durationMonths = yrMatch ? Number(yrMatch[1]) * 12 : moMatch ? Number(moMatch[1]) : undefined;
  const startMatch = text.match(/(?:from|purchase\s*date|start\s*date|valid\s*from)\s*[:.-]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i);
  const endMatch = text.match(/(?:valid\s*(?:till|upto|until)|expiry|end\s*date)\s*[:.-]?\s*(\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4})/i);

  return {
    provider,
    durationMonths,
    startDate: startMatch ? normalizeDateCandidate(startMatch[1]) : undefined,
    endDate: endMatch ? normalizeDateCandidate(endMatch[1]) : undefined,
    termsExcerpt: text.replace(/\s+/g, ' ').trim().slice(0, 240) || undefined,
    rawText: text,
    needsConfirmation: true,
  };
}

/** Detects low-contrast thermal paper receipts from pixel luminance variance. */
export function detectLowContrastFromRgba(rgba: Uint8ClampedArray): { isLowContrast: boolean; stdDev: number } {
  const stride = Math.max(4, Math.floor(rgba.length / 40_000) * 4);
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let i = 0; i < rgba.length; i += stride) {
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    sum += lum;
    sumSq += lum * lum;
    count++;
  }
  if (count === 0) return { isLowContrast: false, stdDev: 0 };
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  const stdDev = Math.sqrt(variance);
  return { isLowContrast: stdDev < 34, stdDev: Math.round(stdDev * 10) / 10 };
}

export interface ProcessedPhotoResult {
  dataUrl: string;
  sizeBytes: number;
  originalSizeBytes: number;
  exifStripped: true;
  compressed: boolean;
  isLowContrastThermal: boolean;
  contrastStdDev: number;
}

/**
 * Re-encodes images via HTMLCanvasElement, stripping all EXIF/GPS metadata by default,
 * optionally enhancing contrast for faded thermal paper receipts, and compressing for storage.
 */
export async function processCapturedImage(
  file: File,
  options: { enhanceContrast?: boolean; keepHighQuality?: boolean } = {},
): Promise<ProcessedPhotoResult> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const maxDim = options.keepHighQuality ? 2600 : APP_CONFIG.maxImageDimension;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const { isLowContrast, stdDev } = detectLowContrastFromRgba(imgData.data);

    if (options.enhanceContrast) {
      const d = imgData.data;
      let min = 255;
      let max = 0;
      for (let i = 0; i < d.length; i += 16) {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (g < min) min = g;
        if (g > max) max = g;
      }
      const span = Math.max(1, max - min);
      for (let i = 0; i < d.length; i += 4) {
        const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const stretched = Math.min(255, Math.max(0, ((g - min) / span) * 255));
        const boosted = stretched < 165 ? stretched * 0.78 : Math.min(255, stretched * 1.08);
        d[i] = d[i + 1] = d[i + 2] = boosted;
      }
      ctx.putImageData(imgData, 0, 0);
    }

    const quality = options.keepHighQuality ? 0.92 : APP_CONFIG.compressedImageQuality;
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const sizeBytes = Math.round((dataUrl.length * 3) / 4);

    return {
      dataUrl,
      sizeBytes,
      originalSizeBytes: file.size,
      exifStripped: true,
      compressed: !options.keepHighQuality,
      isLowContrastThermal: isLowContrast,
      contrastStdDev: stdDev,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Lazy on-device Tesseract.js OCR runner (never uploads images anywhere). */
export async function runOnDeviceOcr(
  imageDataUrl: string,
  lang: 'eng' | 'eng+tam' = 'eng',
  onProgress?: (pct: number) => void,
): Promise<string> {
  const Tesseract = await import('tesseract.js');
  const result = await Tesseract.recognize(imageDataUrl, lang, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });
  return result.data?.text || '';
}
