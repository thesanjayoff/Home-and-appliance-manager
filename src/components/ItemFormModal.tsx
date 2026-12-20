import React, { useState } from 'react';
import { randomId } from '../db/crypto';
import { saveItemEncrypted } from '../db/repo';
import { db } from '../db/db';
import { useI18n } from '../i18n';
import {
  parseInvoiceText,
  parseNameplateText,
  parseWarrantyCardText,
  processCapturedImage,
  runOnDeviceOcr,
} from '../lib/ocr';
import { buildQrPayload } from '../lib/qr';
import { sanitizeText, validateUploadedFile } from '../lib/security';
import { isVoiceSupported, parseVoiceEntry } from '../lib/voice';
import type {
  DocumentAttachment,
  FamilyMember,
  Item,
  ItemCategory,
  ItemCondition,
  ItemStatus,
  LocationNode,
  PaymentMode,
} from '../types';
import { IconCamera, IconMic } from './Icons';

interface ItemFormModalProps {
  existing?: Item;
  locations: LocationNode[];
  members: FamilyMember[];
  bulkMode?: boolean;
  defaultLocationId?: string;
  onSaved: (item: Item) => void;
  onClose: () => void;
}

const CATEGORIES: ItemCategory[] = [
  'kitchen',
  'cooling_heating',
  'electronics',
  'furniture',
  'tools',
  'vehicle_accessories',
  'jewellery_valuables',
  'documents',
  'consumables',
];

const STATUSES: ItemStatus[] = ['in_use', 'stored', 'lent_out', 'in_repair', 'sold', 'gifted', 'recycled', 'lost'];

interface PendingOcrDraft {
  sourceKind: 'invoice' | 'nameplate' | 'warranty_card';
  imageDataUrl: string;
  isLowContrast: boolean;
  enhanced: boolean;
  rawText: string;
  suggestedFields: Partial<Item> & { warrantyMonths?: number };
}

export const ItemFormModal: React.FC<ItemFormModalProps> = ({
  existing,
  locations,
  members,
  bulkMode = false,
  defaultLocationId,
  onSaved,
  onClose,
}) => {
  const { t, lang } = useI18n();
  const [name, setName] = useState(existing?.name || '');
  const [category, setCategory] = useState<ItemCategory>(existing?.category || 'kitchen');
  const [locationId, setLocationId] = useState(existing?.locationId || defaultLocationId || locations[0]?.id || 'loc_kitchen');
  const [brand, setBrand] = useState(existing?.brand || '');
  const [model, setModel] = useState(existing?.model || '');
  const [serialNumber, setSerialNumber] = useState(existing?.serialNumber || '');
  const [purchaseDate, setPurchaseDate] = useState(existing?.purchaseDate || '');
  const [installationDate, setInstallationDate] = useState(existing?.installationDate || '');
  const [seller, setSeller] = useState(existing?.seller || '');
  const [invoiceNumber, setInvoiceNumber] = useState(existing?.invoiceNumber || '');
  const [gstNumber, setGstNumber] = useState(existing?.gstNumber || '');
  const [price, setPrice] = useState(existing?.price != null ? String(existing.price) : '');
  const [gstAmount, setGstAmount] = useState(existing?.gstAmount != null ? String(existing.gstAmount) : '');
  const [currentEstimatedValue, setCurrentEstimatedValue] = useState(existing?.currentEstimatedValue != null ? String(existing.currentEstimatedValue) : '');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(existing?.paymentMode || 'upi');
  const [quantity, setQuantity] = useState(String(existing?.quantity || 1));
  const [condition, setCondition] = useState<ItemCondition>(existing?.condition || 'good');
  const [status, setStatus] = useState<ItemStatus>(existing?.status || 'in_use');
  const [powerWatts, setPowerWatts] = useState(existing?.powerWatts != null ? String(existing.powerWatts) : '');
  const [dailyUsageHours, setDailyUsageHours] = useState(existing?.dailyUsageHours != null ? String(existing.dailyUsageHours) : '');
  const [expectedLifetimeYears, setExpectedLifetimeYears] = useState(existing?.expectedLifetimeYears != null ? String(existing.expectedLifetimeYears) : '');
  const [ownerMemberId, setOwnerMemberId] = useState(existing?.ownerMemberId || members[0]?.id || '');
  const [tagsText, setTagsText] = useState((existing?.tags || []).join(', '));
  const [notes, setNotes] = useState(existing?.notes || '');
  const [capturedPhotos, setCapturedPhotos] = useState<DocumentAttachment[]>([]);
  const [ocrDraft, setOcrDraft] = useState<PendingOcrDraft | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [bulkSavedCount, setBulkSavedCount] = useState(0);

  const handleCapturePhoto = async (
    file: File,
    sourceKind: 'invoice' | 'nameplate' | 'warranty_card' | 'photo',
    enhance = false,
  ) => {
    setError('');
    const check = validateUploadedFile(file);
    if (!check.ok) {
      setError(check.reason || 'Invalid file.');
      return;
    }
    try {
      const processed = await processCapturedImage(file, { enhanceContrast: enhance });
      const doc: DocumentAttachment = {
        id: randomId('doc'),
        kind: sourceKind === 'nameplate' ? 'photo' : sourceKind,
        title: `${sourceKind.replace('_', ' ')} — ${file.name}`,
        mimeType: 'image/jpeg',
        sizeBytes: processed.sizeBytes,
        originalSizeBytes: processed.originalSizeBytes,
        compressed: processed.compressed,
        exifStripped: true,
        isLowContrastThermal: processed.isLowContrastThermal,
        previewDataUrl: processed.dataUrl,
        ocrConfirmed: sourceKind === 'photo',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      setCapturedPhotos((prev) => [...prev, doc]);

      if (sourceKind !== 'photo') {
        setOcrBusy(true);
        setOcrProgress(0);
        try {
          const text = await runOnDeviceOcr(processed.dataUrl, lang === 'ta' ? 'eng+tam' : 'eng', setOcrProgress);
          const suggestedFields: PendingOcrDraft['suggestedFields'] = {};
          if (sourceKind === 'invoice') {
            const parsed = parseInvoiceText(text);
            if (parsed.seller) suggestedFields.seller = parsed.seller;
            if (parsed.date) suggestedFields.purchaseDate = parsed.date;
            if (parsed.totalAmount) suggestedFields.price = parsed.totalAmount;
            if (parsed.gstAmount) suggestedFields.gstAmount = parsed.gstAmount;
            if (parsed.gstNumber) suggestedFields.gstNumber = parsed.gstNumber;
            if (parsed.invoiceNumber) suggestedFields.invoiceNumber = parsed.invoiceNumber;
          } else if (sourceKind === 'nameplate') {
            const parsed = parseNameplateText(text);
            if (parsed.brand) suggestedFields.brand = parsed.brand;
            if (parsed.model) suggestedFields.model = parsed.model;
            if (parsed.serialNumber) suggestedFields.serialNumber = parsed.serialNumber;
            if (parsed.powerWatts) suggestedFields.powerWatts = parsed.powerWatts;
          } else {
            const parsed = parseWarrantyCardText(text);
            if (parsed.provider) suggestedFields.brand = parsed.provider;
            if (parsed.durationMonths) suggestedFields.warrantyMonths = parsed.durationMonths;
            if (parsed.startDate) suggestedFields.purchaseDate = parsed.startDate;
          }
          setOcrDraft({
            sourceKind,
            imageDataUrl: processed.dataUrl,
            isLowContrast: processed.isLowContrastThermal,
            enhanced: enhance,
            rawText: text,
            suggestedFields,
          });
        } catch {
          setOcrDraft({
            sourceKind,
            imageDataUrl: processed.dataUrl,
            isLowContrast: processed.isLowContrastThermal,
            enhanced: enhance,
            rawText: '',
            suggestedFields: {},
          });
        } finally {
          setOcrBusy(false);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process photo.');
    }
  };

  const applyConfirmedOcr = () => {
    if (!ocrDraft) return;
    const f = ocrDraft.suggestedFields;
    if (f.seller && !seller) setSeller(f.seller);
    if (f.purchaseDate) setPurchaseDate(f.purchaseDate);
    if (f.price != null) setPrice(String(f.price));
    if (f.gstAmount != null) setGstAmount(String(f.gstAmount));
    if (f.gstNumber) setGstNumber(f.gstNumber);
    if (f.invoiceNumber) setInvoiceNumber(f.invoiceNumber);
    if (f.brand) setBrand(f.brand);
    if (f.model) setModel(f.model);
    if (f.serialNumber) setSerialNumber(f.serialNumber);
    if (f.powerWatts != null) setPowerWatts(String(f.powerWatts));
    setOcrDraft(null);
  };

  const startVoiceEntry = () => {
    if (!isVoiceSupported()) {
      setError('Voice recognition is not supported in this browser.');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void };
      webkitSpeechRecognition?: new () => { lang: string; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; start: () => void };
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = lang === 'ta' ? 'ta-IN' : 'en-IN';
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      const parsed = parseVoiceEntry(transcript);
      if (parsed.name) setName(parsed.name);
      if (parsed.brand) setBrand(parsed.brand);
      if (parsed.price != null) setPrice(String(parsed.price));
      if (parsed.category) setCategory(parsed.category);
    };
    rec.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = sanitizeText(name, 140);
    if (!cleanName) {
      setError('Item name is required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const id = existing?.id || randomId('it');
      const now = new Date().toISOString();
      const item: Item = {
        id,
        name: cleanName,
        nameTa: existing?.nameTa,
        category,
        locationId,
        brand: sanitizeText(brand, 80),
        model: sanitizeText(model, 80),
        serialNumber: sanitizeText(serialNumber, 80),
        purchaseDate: purchaseDate || undefined,
        installationDate: installationDate || undefined,
        seller: sanitizeText(seller, 80) || undefined,
        invoiceNumber: sanitizeText(invoiceNumber, 60) || undefined,
        gstNumber: sanitizeText(gstNumber, 32) || undefined,
        price: price !== '' ? Math.max(0, Number(price) || 0) : undefined,
        gstAmount: gstAmount !== '' ? Math.max(0, Number(gstAmount) || 0) : undefined,
        currentEstimatedValue: currentEstimatedValue !== '' ? Math.max(0, Number(currentEstimatedValue) || 0) : undefined,
        paymentMode,
        quantity: Math.max(1, Math.round(Number(quantity) || 1)),
        condition,
        status,
        powerWatts: powerWatts !== '' ? Math.max(0, Number(powerWatts) || 0) : undefined,
        dailyUsageHours: dailyUsageHours !== '' ? Math.max(0, Number(dailyUsageHours) || 0) : undefined,
        expectedLifetimeYears: expectedLifetimeYears !== '' ? Math.max(1, Number(expectedLifetimeYears) || 1) : undefined,
        ownerMemberId: ownerMemberId || undefined,
        tags: tagsText.split(',').map((s) => sanitizeText(s, 36)).filter(Boolean),
        notes: sanitizeText(notes, 1000) || undefined,
        customFields: existing?.customFields || {},
        photoIds: [...(existing?.photoIds || []), ...capturedPhotos.map((p) => p.id)],
        qrCode: existing?.qrCode || buildQrPayload('item', id),
        lending: existing?.lending,
        resale: existing?.resale,
        disposal: existing?.disposal,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await saveItemEncrypted(item, !existing);
      if (capturedPhotos.length > 0) {
        await db.documents.bulkPut(capturedPhotos.map((doc) => ({ ...doc, itemId: id })));
      }
      onSaved(item);

      if (bulkMode && !existing) {
        setBulkSavedCount((c) => c + 1);
        setName('');
        setBrand('');
        setModel('');
        setSerialNumber('');
        setPrice('');
        setNotes('');
        setCapturedPhotos([]);
        setOcrDraft(null);
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="item-form-title">
      <div className="modal-sheet stack">
        <div className="row-between">
          <div>
            <h2 id="item-form-title">
              {existing ? t('common.edit') : bulkMode ? t('items.bulkCapture') : t('items.addItem')}
            </h2>
            {bulkSavedCount > 0 && (
              <span className="xs" style={{ color: 'var(--ok)', fontWeight: 600 }}>
                {bulkSavedCount} saved in this room session
              </span>
            )}
          </div>
          <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>
            {t('common.close')}
          </button>
        </div>

        {/* Fast camera / OCR / voice bar */}
        <div className="card-tint stack-sm">
          <div className="row-wrap">
            <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}>
              <IconCamera size={16} /> Invoice OCR
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && handleCapturePhoto(e.target.files[0], 'invoice', false)}
              />
            </label>
            <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}>
              <IconCamera size={16} /> Nameplate OCR
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && handleCapturePhoto(e.target.files[0], 'nameplate', false)}
              />
            </label>
            <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}>
              <IconCamera size={16} /> Warranty card
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && handleCapturePhoto(e.target.files[0], 'warranty_card', false)}
              />
            </label>
            <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}>
              <IconCamera size={16} /> Photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => e.target.files?.[0] && handleCapturePhoto(e.target.files[0], 'photo', false)}
              />
            </label>
            <button type="button" className="btn btn-sm btn-secondary" onClick={startVoiceEntry}>
              <IconMic size={16} /> Voice
            </button>
          </div>
          <p className="xs muted">
            EXIF/GPS location metadata is stripped automatically. {t('items.ocrNote')}
          </p>
          {ocrBusy && (
            <p className="small" style={{ fontWeight: 600, color: 'var(--primary)' }}>
              Running on-device OCR... {ocrProgress}%
            </p>
          )}
        </div>

        {/* Mandatory side-by-side OCR confirmation panel */}
        {ocrDraft && (
          <div className="card-warn stack-sm">
            <div className="row-between">
              <h3>Confirm extracted {ocrDraft.sourceKind.replace('_', ' ')} fields</h3>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setOcrDraft(null)}>
                Discard
              </button>
            </div>
            {ocrDraft.isLowContrast && (
              <div className="disclaimer-note" style={{ borderColor: 'color-mix(in srgb, var(--warn) 38%, var(--border))', background: 'var(--warn-soft)' }}>
                {t('items.fadingReceipt')}
              </div>
            )}
            <div className="grid-2" style={{ alignItems: 'start' }}>
              <img
                src={ocrDraft.imageDataUrl}
                alt="Captured source"
                style={{ width: '100%', maxHeight: 220, objectFit: 'contain', borderRadius: 10, border: '1px solid var(--border)', background: '#fff' }}
              />
              <div className="stack-sm">
                <p className="xs muted">Suggested values (edit after applying if needed):</p>
                <div className="small">
                  {Object.entries(ocrDraft.suggestedFields).length === 0 ? (
                    <span className="muted">No structured fields detected. Type manually or re-scan in bright light.</span>
                  ) : (
                    Object.entries(ocrDraft.suggestedFields).map(([k, v]) => (
                      <div key={k}><strong>{k}:</strong> {String(v)}</div>
                    ))
                  )}
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={applyConfirmedOcr}>
                  {t('common.confirm')} &amp; prefill
                </button>
              </div>
            </div>
          </div>
        )}

        <form className="stack" onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="it-name">Item name *</label>
              <input id="it-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. LG 1.5T Split AC" required />
            </div>
            <div className="field">
              <label htmlFor="it-cat">Category</label>
              <select id="it-cat" className="select" value={category} onChange={(e) => setCategory(e.target.value as ItemCategory)}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{t(`items.category.${c}`)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="it-loc">Location</label>
              <select id="it-loc" className="select" value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                {locations.filter((l) => !l.deletedAt).map((l) => (
                  <option key={l.id} value={l.id}>{lang === 'ta' && l.nameTa ? l.nameTa : l.name} ({l.kind})</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="it-owner">Owner (family member)</label>
              <select id="it-owner" className="select" value={ownerMemberId} onChange={(e) => setOwnerMemberId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="it-brand">Brand</label>
              <input id="it-brand" className="input" value={brand} onChange={(e) => setBrand(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-model">Model</label>
              <input id="it-model" className="input" value={model} onChange={(e) => setModel(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-serial">Serial number (encrypted)</label>
              <input id="it-serial" className="input mono" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-status">Status</label>
              <select id="it-status" className="select" value={status} onChange={(e) => setStatus(e.target.value as ItemStatus)}>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{t(`items.status.${s}`)}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="it-pdate">Purchase date</label>
              <input id="it-pdate" className="input" type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-idate">Installation date</label>
              <input id="it-idate" className="input" type="date" value={installationDate} onChange={(e) => setInstallationDate(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-price">Price (INR)</label>
              <input id="it-price" className="input" type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-gst-amt">GST amount (INR)</label>
              <input id="it-gst-amt" className="input" type="number" min="0" value={gstAmount} onChange={(e) => setGstAmount(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-seller">Seller / store</label>
              <input id="it-seller" className="input" value={seller} onChange={(e) => setSeller(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-inv">Invoice number</label>
              <input id="it-inv" className="input" value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-gstin">Seller GSTIN (encrypted)</label>
              <input id="it-gstin" className="input mono" value={gstNumber} onChange={(e) => setGstNumber(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-val">Current est. value (user estimate)</label>
              <input id="it-val" className="input" type="number" min="0" value={currentEstimatedValue} onChange={(e) => setCurrentEstimatedValue(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-watts">Power rating (watts, optional)</label>
              <input id="it-watts" className="input" type="number" min="0" value={powerWatts} onChange={(e) => setPowerWatts(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-hrs">Daily usage hours (optional)</label>
              <input id="it-hrs" className="input" type="number" min="0" max="24" step="0.25" value={dailyUsageHours} onChange={(e) => setDailyUsageHours(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-life">Expected lifetime (years)</label>
              <input id="it-life" className="input" type="number" min="1" max="50" value={expectedLifetimeYears} onChange={(e) => setExpectedLifetimeYears(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-pay">Payment mode</label>
              <select id="it-pay" className="select" value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="emi">EMI</option>
                <option value="netbanking">Netbanking</option>
                <option value="cash">Cash</option>
                <option value="gift">Gift</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="it-qty">Quantity</label>
              <input id="it-qty" className="input" type="number" min="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="it-cond">Condition</label>
              <select id="it-cond" className="select" value={condition} onChange={(e) => setCondition(e.target.value as ItemCondition)}>
                <option value="new">New</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="needs_repair">Needs repair</option>
                <option value="broken">Broken</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="it-tags">Tags (comma-separated)</label>
            <input id="it-tags" className="input" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="insured, essential, kitchen" />
          </div>

          <div className="field">
            <label htmlFor="it-notes">Private notes (encrypted)</label>
            <textarea id="it-notes" className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>

          {capturedPhotos.length > 0 && (
            <div className="row-wrap">
              {capturedPhotos.map((p) => (
                <div key={p.id} className="badge badge-primary">
                  {p.kind} · {Math.round(p.sizeBytes / 1024)} KB · EXIF stripped
                </div>
              ))}
            </div>
          )}

          {error && <p className="small" style={{ color: 'var(--accent)', fontWeight: 600 }}>{error}</p>}

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? '...' : bulkMode && !existing ? 'Save & add next' : t('common.save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
