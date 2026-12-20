import { APP_NAME, STORAGE_KEYS } from '../config';
import type { AiSettings, Item, Language, ServiceLog, Warranty } from '../types';
import { evaluateWarranty } from './warranty';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  enabled: false, // STRICTLY off by default
  provider: 'local_heuristic',
  redactPersonalData: true,
  requireConfirmation: true,
};

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.aiSettings);
    if (raw) return { ...DEFAULT_AI_SETTINGS, ...(JSON.parse(raw) as Partial<AiSettings>) };
  } catch {
    // ignore
  }
  return DEFAULT_AI_SETTINGS;
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(STORAGE_KEYS.aiSettings, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

/** Redacts personal identifiers before any optional user-approved prompt preview. */
export function redactPersonalData(text: string): string {
  return (text || '')
    .replace(/\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/gi, '[GSTIN_REDACTED]')
    .replace(/\b(?:\+91[-\s]?)?[6-9]\d{9}\b/g, '[PHONE_REDACTED]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL_REDACTED]')
    .replace(/\b\d{12,16}\b/g, '[NUMBER_REDACTED]');
}

/** Defends against prompt injection embedded inside untrusted invoices/manuals. */
export function sanitizeUntrustedDocumentText(text: string): string {
  return (text || '')
    .replace(/ignore (all |previous |above )?instructions/gi, '[removed-untrusted-directive]')
    .replace(/system\s*:/gi, '[removed-role-marker]')
    .replace(/you are now/gi, '[removed-untrusted-directive]')
    .slice(0, 6000);
}

export interface GroundedAnswer {
  answer: string;
  citations: string[];
  structuredFactsOnly: boolean;
  label: string;
}

/**
 * Answers household questions directly from STRUCTURED records (dates/amounts never hallucinated by an LLM).
 */
export function answerFromStructuredRecords(
  question: string,
  items: Item[],
  warranties: Warranty[],
  serviceLogs: ServiceLog[],
  today: string,
  lang: Language,
): GroundedAnswer {
  const q = (question || '').toLowerCase();
  const matchedItem =
    items.find((i) => !i.deletedAt && (q.includes(i.name.toLowerCase()) || (i.brand && q.includes(i.brand.toLowerCase()) && q.includes(i.category.replace('_', ' '))))) ||
    items.find((i) => !i.deletedAt && i.name.toLowerCase().split(/\s+/).some((tok) => tok.length >= 4 && q.includes(tok)));

  if (!matchedItem) {
    return {
      answer:
        lang === 'ta'
          ? 'பொருந்தும் பொருள் கிடைக்கவில்லை. பொருளின் பெயர் அல்லது பிராண்டைச் சேர்த்துக் கேட்கவும் (எ.கா. "LG AC warranty").'
          : 'No matching item found in your stored records. Mention an item name or brand (for example, "fridge warranty" or "last LG AC service").',
      citations: [],
      structuredFactsOnly: true,
      label: `${APP_NAME} local structured lookup`,
    };
  }

  const itemWarranties = warranties
    .filter((w) => w.itemId === matchedItem.id && !w.deletedAt)
    .map((w) => evaluateWarranty(w, matchedItem, today));
  const itemLogs = serviceLogs
    .filter((s) => s.itemId === matchedItem.id && !s.deletedAt)
    .sort((a, b) => b.complaintDate.localeCompare(a.complaintDate));

  const parts: string[] = [];
  const citations: string[] = [`Item record: ${matchedItem.name}`];

  if (itemWarranties.length > 0) {
    for (const ev of itemWarranties) {
      parts.push(
        `${ev.warranty.type}${ev.warranty.componentName ? ` (${ev.warranty.componentName})` : ''}: ${ev.effectiveEndDate ?? (ev.warranty.isLifetime ? 'Lifetime' : 'Start date missing')} [${ev.status}]. Derivation: ${ev.derivation}`,
      );
      citations.push(`Warranty: ${ev.warranty.provider} (${ev.warranty.sourcePageNote || ev.warranty.startRule})`);
    }
  } else {
    parts.push('No warranty record is stored for this item.');
  }

  if (itemLogs.length > 0) {
    const last = itemLogs[0];
    parts.push(`Last service log (${last.complaintDate}): ${last.diagnosis || 'No diagnosis'} — ₹${last.costPaid} (${last.wasCharged ? 'charged' : 'free'}), outcome: ${last.outcome}.`);
    citations.push(`Service log: ${last.complaintDate} (${last.ticketNumber || 'no ticket #'})`);
  }

  return {
    answer: parts.join(' '),
    citations,
    structuredFactsOnly: true,
    label: `${APP_NAME} local structured lookup (confirm with brand)`,
  };
}

/** Summarizes a user-uploaded terms snippet locally with explicit citation & non-authoritative disclaimer. */
export function summarizeTermsLocally(rawDocText: string, sourceLabel: string): GroundedAnswer {
  const safe = sanitizeUntrustedDocumentText(rawDocText);
  const sentences = safe
    .split(/(?<=[.!?])\s+|\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);
  const key = sentences.filter((s) => /warrant|year|month|exclu|void|compressor|motor|free|install|service|repair|charge/i.test(s)).slice(0, 5);
  const chosen = key.length ? key : sentences.slice(0, 4);
  return {
    answer: chosen.length
      ? `${chosen.join(' ')} — Always verify against the original printed document.`
      : 'No key terms detected. Please read the source document directly.',
    citations: [`Source excerpt: ${sourceLabel}`],
    structuredFactsOnly: false,
    label: 'Local heuristic summary (not authoritative — confirm from source)',
  };
}
