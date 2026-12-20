import { APP_CONFIG } from '../config';
import { randomBytes } from '../db/crypto';
import type { SharedLinkRecord } from '../types';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

/** Sanitizes untrusted plain text to prevent control-character or script injection when rendered/exported. */
export function sanitizeText(input: string | undefined | null, maxLen = 2000): string {
  if (!input) return '';
  return String(input)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/javascript:/gi, '')
    .slice(0, maxLen)
    .trim();
}

export function safeExternalUrl(url: string | undefined | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export interface FileValidationResult {
  ok: boolean;
  reason?: string;
}

/** Validates untrusted uploads by size, extension/MIME type, and magic bytes. */
export function validateUploadedFile(file: { name: string; type: string; size: number }, headerBytes?: Uint8Array): FileValidationResult {
  if (file.size <= 0) return { ok: false, reason: 'File is empty.' };
  if (file.size > APP_CONFIG.maxAttachmentBytes) {
    return { ok: false, reason: `File exceeds limit of ${Math.round(APP_CONFIG.maxAttachmentBytes / (1024 * 1024))} MB.` };
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.exe') || lower.endsWith('.html') || lower.endsWith('.htm') || lower.endsWith('.svg') || lower.endsWith('.js')) {
    return { ok: false, reason: 'Executable, HTML, SVG, and script files are blocked for security.' };
  }
  if (file.type && !ALLOWED_MIME_TYPES.has(file.type)) {
    return { ok: false, reason: `Unsupported file type: ${file.type}` };
  }
  if (headerBytes && headerBytes.length >= 4) {
    if (file.type === 'application/pdf') {
      const isPdf = headerBytes[0] === 0x25 && headerBytes[1] === 0x50 && headerBytes[2] === 0x44 && headerBytes[3] === 0x46; // %PDF
      if (!isPdf) return { ok: false, reason: 'File content does not match a valid PDF header.' };
    }
    if (file.type === 'image/png') {
      const isPng = headerBytes[0] === 0x89 && headerBytes[1] === 0x50 && headerBytes[2] === 0x4e && headerBytes[3] === 0x47;
      if (!isPng) return { ok: false, reason: 'File content does not match a valid PNG header.' };
    }
    if (file.type === 'image/jpeg') {
      const isJpg = headerBytes[0] === 0xff && headerBytes[1] === 0xd8 && headerBytes[2] === 0xff;
      if (!isJpg) return { ok: false, reason: 'File content does not match a valid JPEG header.' };
    }
  }
  return { ok: true };
}

/** Neutralizes formula injection when exporting user text to CSV/Excel. */
export function csvSafeCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) return `'${s}`;
  return s;
}

/** Generates a 256-bit high-entropy URL-safe token for share links. */
export function generateShareToken(): string {
  const bytes = randomBytes(32);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function createSharedLink(
  kind: SharedLinkRecord['kind'],
  entityId: string,
  label: string,
  validHours = 72,
): SharedLinkRecord {
  const now = Date.now();
  return {
    id: `lnk_${now}_${Math.random().toString(36).slice(2, 7)}`,
    token: generateShareToken(),
    kind,
    entityId,
    label: sanitizeText(label, 120),
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + validHours * 3_600_000).toISOString(),
  };
}

export function isSharedLinkValid(link: SharedLinkRecord, nowIso = new Date().toISOString()): boolean {
  if (link.revokedAt) return false;
  return new Date(link.expiresAt).getTime() > new Date(nowIso).getTime();
}
