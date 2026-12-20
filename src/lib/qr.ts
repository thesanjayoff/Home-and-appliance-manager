import QRCode from 'qrcode';
import { APP_CONFIG } from '../config';

export type QrEntityKind = 'item' | 'location' | 'box' | 'invite';

export function buildQrPayload(kind: QrEntityKind, id: string): string {
  return `${APP_CONFIG.slug.toUpperCase()}:${kind.toUpperCase()}:${id}`;
}

export function parseQrPayload(raw: string): { kind: QrEntityKind; id: string } | null {
  const trimmed = (raw || '').trim();
  const parts = trimmed.split(':');
  if (parts.length < 3) return null;
  const kindRaw = parts[1].toLowerCase();
  if (kindRaw !== 'item' && kindRaw !== 'location' && kindRaw !== 'box' && kindRaw !== 'invite') return null;
  const id = parts.slice(2).join(':').trim();
  if (!id) return null;
  return { kind: kindRaw, id };
}

export async function renderQrDataUrl(payload: string, width = 220): Promise<string> {
  return QRCode.toDataURL(payload, {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#1b221e', light: '#ffffff' },
  });
}

export async function renderPrintableLabelsHtml(
  labels: Array<{ title: string; subtitle: string; payload: string }>,
): Promise<string> {
  const cards = await Promise.all(
    labels.map(async (l) => {
      const img = await renderQrDataUrl(l.payload, 140);
      return `<div class="lbl"><img src="${img}" alt="QR"/><div class="t">${escapeHtml(l.title)}</div><div class="s">${escapeHtml(l.subtitle)}</div><div class="c">${escapeHtml(l.payload)}</div></div>`;
    }),
  );
  return `<!doctype html><html><head><meta charset="utf-8"/><title>${APP_CONFIG.name} QR Labels</title><style>body{font-family:sans-serif;margin:16px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.lbl{border:1px solid #ccc;border-radius:8px;padding:10px;text-align:center;page-break-inside:avoid}.t{font-weight:700;font-size:13px;margin-top:4px}.s{font-size:11px;color:#555}.c{font-family:monospace;font-size:9px;color:#888;margin-top:3px}</style></head><body><div class="grid">${cards.join('')}</div></body></html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
