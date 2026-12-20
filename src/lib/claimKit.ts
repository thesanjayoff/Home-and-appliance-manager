import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME } from '../config';
import type { BrandContact, DocumentAttachment, Item, Language, ServiceLog, Warranty } from '../types';
import { evaluateWarranty } from './warranty';

export interface ClaimKitInput {
  item: Item;
  warranties: Warranty[];
  serviceLogs: ServiceLog[];
  documents: DocumentAttachment[];
  brandContact?: BrandContact;
  faultDescription: string;
  customerName: string;
  customerPhone?: string;
  lang: Language;
  today?: string;
}

export interface ClaimKitBundle {
  coverMessage: string;
  whatsappUrl: string;
  mailtoUrl: string;
  summaryLines: string[];
  disclaimer: string;
}

export function buildClaimKitText(input: ClaimKitInput): ClaimKitBundle {
  const { item, warranties, serviceLogs, documents, brandContact, faultDescription, customerName, customerPhone, lang } = input;
  const activeWarranties = warranties
    .filter((w) => w.itemId === item.id && !w.deletedAt)
    .map((w) => evaluateWarranty(w, item, input.today));
  const itemLogs = serviceLogs
    .filter((s) => s.itemId === item.id && !s.deletedAt)
    .sort((a, b) => b.complaintDate.localeCompare(a.complaintDate));
  const itemDocs = documents.filter((d) => d.itemId === item.id && !d.deletedAt);

  const warrantyLines = activeWarranties.length
    ? activeWarranties.map(
        (ev) =>
          `- ${ev.warranty.type}${ev.warranty.componentName ? ` (${ev.warranty.componentName})` : ''} | ${ev.warranty.provider} | End: ${ev.effectiveEndDate ?? (ev.warranty.isLifetime ? 'Lifetime' : 'Not set')} | ${ev.derivation}`,
      )
    : ['- None recorded'];

  const ticketLines = itemLogs.length
    ? itemLogs.slice(0, 8).map((s) => `- ${s.complaintDate} | Ticket: ${s.ticketNumber || 'N/A'} | ${s.diagnosis || 'No diagnosis'} | ₹${s.costPaid}`)
    : ['- No prior service logs'];

  const docLines = itemDocs.map((d) => `- ${d.kind}: ${d.title}`);

  const disclaimer =
    lang === 'ta'
      ? 'குறிப்பு: இது சேமிக்கப்பட்ட ஆவணங்களின் சுருக்கம் மட்டுமே. உத்தரவாத தகுதியை சம்பந்தப்பட்ட நிறுவனத்திடம் உறுதிப்படுத்தவும். இந்த செயலி எங்கும் தானாக புகார் சமர்ப்பிக்காது.'
      : `Note: Prepared locally with ${APP_NAME} from your stored records. Please confirm actual warranty eligibility directly with the brand. ${APP_NAME} does not submit claims anywhere.`;

  const coverMessage =
    lang === 'ta'
      ? [
          `வணக்கம் ${item.brand || ''} சேவை மையம்,`,
          '',
          `எனது சாதனத்திற்கான சேவை / உத்தரவாத கோரிக்கையைப் பதிவு செய்ய விரும்புகிறேன்:`,
          `பொருள்: ${item.name}`,
          `பிராண்ட் / மாடல்: ${item.brand || '-'} / ${item.model || '-'}`,
          `வரிசை எண் (Serial): ${item.serialNumber || '-'}`,
          `கொள்முதல் தேதி: ${item.purchaseDate || '-'}`,
          `நிறுவப்பட்ட தேதி: ${item.installationDate || '-'}`,
          `விலைப்பட்டியல் எண்: ${item.invoiceNumber || '-'}`,
          `பிரச்சனை விவரம்: ${faultDescription || '(இங்கே விவரிக்கவும்)'}`,
          '',
          'சேமிக்கப்பட்ட உத்தரவாத விவரங்கள்:',
          ...warrantyLines,
          '',
          'முந்தைய சேவைப் பதிவுகள்:',
          ...ticketLines,
          '',
          `இணைக்கப்பட்ட ஆவணங்கள் (${itemDocs.length}):`,
          ...(docLines.length ? docLines : ['- ஏதுமில்லை']),
          '',
          `பெயர்: ${customerName || '-'}${customerPhone ? ` | தொலைபேசி: ${customerPhone}` : ''}`,
          '',
          disclaimer,
        ].join('\n')
      : [
          `Hello ${item.brand || ''} Customer Support,`,
          '',
          `I would like to log a service request with the following recorded details:`,
          `Item: ${item.name}`,
          `Brand / Model: ${item.brand || '-'} / ${item.model || '-'}`,
          `Serial Number: ${item.serialNumber || '-'}`,
          `Purchase Date: ${item.purchaseDate || '-'}`,
          `Installation Date: ${item.installationDate || '-'}`,
          `Invoice Number: ${item.invoiceNumber || '-'}`,
          `Reported Issue: ${faultDescription || '(describe the issue here)'}`,
          '',
          'Stored Warranty Details (for confirmation):',
          ...warrantyLines,
          '',
          'Prior Service History:',
          ...ticketLines,
          '',
          `Attached Proof Records (${itemDocs.length}):`,
          ...(docLines.length ? docLines : ['- None attached']),
          '',
          `Customer: ${customerName || '-'}${customerPhone ? ` | Phone: ${customerPhone}` : ''}`,
          '',
          disclaimer,
        ].join('\n');

  const phoneClean = (brandContact?.whatsapp || brandContact?.customerCarePhone || '').replace(/[^\d]/g, '');
  const whatsappUrl = `https://wa.me/${phoneClean}?text=${encodeURIComponent(coverMessage)}`;
  const emailTo = brandContact?.email || '';
  const subject = encodeURIComponent(`Service Request — ${item.brand} ${item.model} (${item.serialNumber || 'no serial'})`);
  const mailtoUrl = `mailto:${emailTo}?subject=${subject}&body=${encodeURIComponent(coverMessage)}`;

  return {
    coverMessage,
    whatsappUrl,
    mailtoUrl,
    summaryLines: [...warrantyLines, ...ticketLines],
    disclaimer,
  };
}

export function generateClaimKitPdf(input: ClaimKitInput): jsPDF {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const kit = buildClaimKitText({ ...input, lang: 'en' }); // jsPDF core Helvetica renders Latin reliably

  doc.setFontSize(18);
  doc.setTextColor(29, 92, 78);
  doc.text(`${APP_NAME} — Service Claim Kit`, 40, 48);

  doc.setFontSize(10);
  doc.setTextColor(78, 89, 83);
  doc.text(`Prepared on: ${input.today || new Date().toISOString().slice(0, 10)} · Sent by the user (not auto-submitted)`, 40, 66);

  autoTable(doc, {
    startY: 82,
    head: [['Field', 'Recorded Value']],
    body: [
      ['Item', input.item.name],
      ['Brand / Model', `${input.item.brand || '-'} / ${input.item.model || '-'}`],
      ['Serial Number', input.item.serialNumber || '-'],
      ['Purchase Date', input.item.purchaseDate || '-'],
      ['Installation Date', input.item.installationDate || '-'],
      ['Seller', input.item.seller || '-'],
      ['Invoice Number', input.item.invoiceNumber || '-'],
      ['Purchase Price', input.item.price != null ? `INR ${input.item.price}` : '-'],
      ['Reported Issue', input.faultDescription || '-'],
      ['Customer Contact', `${input.customerName || '-'} ${input.customerPhone || ''}`.trim()],
      ['Brand Support (user dir)', `${input.brandContact?.customerCarePhone || '-'} / ${input.brandContact?.email || '-'}`],
    ],
    headStyles: { fillColor: [29, 92, 78] },
  });

  const afterItemY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 300;
  const warranties = input.warranties
    .filter((w) => w.itemId === input.item.id && !w.deletedAt)
    .map((w) => evaluateWarranty(w, input.item, input.today));

  if (warranties.length > 0) {
    autoTable(doc, {
      startY: afterItemY + 18,
      head: [['Warranty Type', 'Provider', 'End Date', 'Derivation']],
      body: warranties.map((ev) => [
        `${ev.warranty.type}${ev.warranty.componentName ? ` (${ev.warranty.componentName})` : ''}`,
        ev.warranty.provider,
        ev.effectiveEndDate ?? (ev.warranty.isLifetime ? 'Lifetime' : 'Not set'),
        ev.derivation,
      ]),
      headStyles: { fillColor: [29, 92, 78] },
    });
  }

  const afterWarY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterItemY + 20;
  const logs = input.serviceLogs.filter((s) => s.itemId === input.item.id && !s.deletedAt);
  if (logs.length > 0) {
    autoTable(doc, {
      startY: afterWarY + 18,
      head: [['Date', 'Ticket #', 'Diagnosis', 'Cost', 'Outcome']],
      body: logs.map((l) => [l.complaintDate, l.ticketNumber || '-', l.diagnosis || '-', `INR ${l.costPaid}`, l.outcome]),
      headStyles: { fillColor: [78, 89, 83] },
    });
  }

  const footerY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterWarY) + 24;
  doc.setFontSize(9);
  doc.setTextColor(111, 122, 116);
  const splitNote = doc.splitTextToSize(kit.disclaimer, 515);
  doc.text(splitNote, 40, Math.min(footerY, 790));

  return doc;
}
