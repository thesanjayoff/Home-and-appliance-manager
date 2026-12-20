import React, { useEffect, useState } from 'react';
import { dateOnly } from '@veedu/reminder-engine';
import { db } from '../db/db';
import { randomId } from '../db/crypto';
import { logAudit, saveItemEncrypted } from '../db/repo';
import { useI18n } from '../i18n';
import { buildClaimKitText, generateClaimKitPdf } from '../lib/claimKit';
import { renderQrDataUrl } from '../lib/qr';
import { detectRepeatFailure } from '../lib/service';
import { RESALE_CHECKLIST_LABELS } from '../lib/templates';
import { getCoverageToday } from '../lib/warranty';
import type {
  BrandContact,
  ComplaintChannel,
  DisposalRecord,
  DocumentAttachment,
  Item,
  LocationNode,
  ServiceLog,
  Warranty,
  WarrantyStartRule,
  WarrantyType,
} from '../types';
import { IconAlert, IconChevronLeft, IconDownload, IconFileText, IconTrash } from '../components/Icons';

// Helper fallback if IconEditPlaceholder is not exported
const SafeEditLabel = 'Edit';

interface ItemDetailPageProps {
  item: Item;
  locations: LocationNode[];
  documents: DocumentAttachment[];
  warranties: Warranty[];
  serviceLogs: ServiceLog[];
  brands: BrandContact[];
  ownerName: string;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenRepairHelper: (itemId: string) => void;
}

export const ItemDetailPage: React.FC<ItemDetailPageProps> = ({
  item,
  locations,
  documents,
  warranties,
  serviceLogs,
  brands,
  ownerName,
  onBack,
  onEdit,
  onDelete,
  onOpenRepairHelper,
}) => {
  const { t, lang } = useI18n();
  const today = dateOnly(new Date());
  const [qrUrl, setQrUrl] = useState('');
  const [showClaimModal, setShowClaimModal] = useState(false);
  const [faultDesc, setFaultDesc] = useState('');
  const [showAddWarranty, setShowAddWarranty] = useState(false);
  const [showAddService, setShowAddService] = useState(false);
  const [showLendForm, setShowLendForm] = useState(false);
  const [showResale, setShowResale] = useState(false);

  // Warranty draft
  const [wType, setWType] = useState<WarrantyType>('product');
  const [wComp, setWComp] = useState('');
  const [wProvider, setWProvider] = useState(item.brand || '');
  const [wRule, setWRule] = useState<WarrantyStartRule>('purchase_date');
  const [wMonths, setWMonths] = useState('12');
  const [wTerms, setWTerms] = useState('');

  // Service draft
  const [sDate, setSDate] = useState(today);
  const [sChannel, setSChannel] = useState<ComplaintChannel>('app');
  const [sTicket, setSTicket] = useState('');
  const [sDiag, setSDiag] = useState('');
  const [sCost, setSCost] = useState('0');
  const [sCharged, setSCharged] = useState(true);

  // Lending draft
  const [borrower, setBorrower] = useState(item.lending?.borrowerName || '');
  const [borrowerPhone, setBorrowerPhone] = useState(item.lending?.borrowerPhone || '');
  const [returnDue, setReturnDue] = useState(item.lending?.expectedReturnDate || '');

  // Disposal draft
  const [disposalMethod, setDisposalMethod] = useState<DisposalRecord['method']>(item.disposal?.method || 'ewaste_authorized');
  const [disposalChannel, setDisposalChannel] = useState(item.disposal?.channel || '');

  useEffect(() => {
    renderQrDataUrl(item.qrCode, 160).then(setQrUrl).catch(() => {});
  }, [item.qrCode]);

  const loc = locations.find((l) => l.id === item.locationId);
  const coverage = getCoverageToday(item, warranties, today);
  const itemLogs = serviceLogs.filter((s) => s.itemId === item.id && !s.deletedAt).sort((a, b) => b.complaintDate.localeCompare(a.complaintDate));
  const itemDocs = documents.filter((d) => d.itemId === item.id && !d.deletedAt);
  const repeat = detectRepeatFailure(item.id, serviceLogs, today);
  const brandMatch = brands.find((b) => item.brand && b.brand.toLowerCase().includes(item.brand.toLowerCase()));

  const claimKit = buildClaimKitText({
    item,
    warranties,
    serviceLogs,
    documents,
    brandContact: brandMatch,
    faultDescription: faultDesc,
    customerName: ownerName,
    lang,
    today,
  });

  const handleAddWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const w: Warranty = {
      id: randomId('war'),
      itemId: item.id,
      type: wType,
      componentName: wType === 'component' ? wComp.trim() : undefined,
      provider: wProvider.trim() || item.brand || 'Brand',
      startRule: wRule,
      durationMonths: Math.max(1, Number(wMonths) || 12),
      termsSummary: wTerms.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    await db.warranties.put(w);
    await logAudit('create', 'warranty', w.id, `Added ${w.type} warranty to ${item.name}`);
    setShowAddWarranty(false);
    setWComp('');
    setWTerms('');
  };

  const handleAddService = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    const log: ServiceLog = {
      id: randomId('srv'),
      itemId: item.id,
      complaintDate: sDate,
      channel: sChannel,
      ticketNumber: sTicket.trim() || undefined,
      diagnosis: sDiag.trim() || undefined,
      costPaid: Math.max(0, Number(sCost) || 0),
      wasCharged: sCharged,
      outcome: 'resolved',
      visitDates: [sDate],
      photoIds: [],
      createdAt: now,
      updatedAt: now,
    };
    await db.serviceLogs.put(log);
    await logAudit('create', 'serviceLog', log.id, `Logged service for ${item.name}`);
    setShowAddService(false);
    setSTicket('');
    setSDiag('');
    setSCost('0');
  };

  const handleSaveLending = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveItemEncrypted({
      ...item,
      status: 'lent_out',
      lending: {
        borrowerName: borrower.trim(),
        borrowerPhone: borrowerPhone.trim() || undefined,
        lentDate: item.lending?.lentDate || today,
        expectedReturnDate: returnDue || undefined,
      },
    });
    setShowLendForm(false);
  };

  const handleMarkReturned = async () => {
    await saveItemEncrypted({
      ...item,
      status: 'in_use',
      lending: undefined,
    });
  };

  const handleToggleResaleKey = async (key: keyof NonNullable<Item['resale']>) => {
    const current = item.resale || {
      factoryReset: false,
      accountsRemoved: false,
      simMemoryRemoved: false,
      personalDataErased: false,
      locksRemoved: false,
    };
    await saveItemEncrypted({
      ...item,
      resale: {
        ...current,
        [key]: !current[key],
      },
    });
  };

  const handleSaveDisposal = async () => {
    await saveItemEncrypted({
      ...item,
      status: 'recycled',
      disposal: {
        method: disposalMethod,
        channel: disposalChannel.trim() || undefined,
        date: today,
      },
    });
  };

  return (
    <div className="stack">
      <div className="row-between">
        <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>
          <IconChevronLeft size={18} /> Back
        </button>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowClaimModal(true)}>
            <IconFileText size={16} /> Claim kit
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onEdit}>
            {SafeEditLabel}
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={onDelete}>
            <IconTrash size={16} /> {t('common.delete')}
          </button>
        </div>
      </div>

      {/* Header card */}
      <div className="card row-between" style={{ alignItems: 'flex-start' }}>
        <div className="stack-sm">
          <h1>{lang === 'ta' && item.nameTa ? item.nameTa : item.name}</h1>
          <p className="small secondary">
            {[item.brand, item.model].filter(Boolean).join(' · ')} · {loc ? (lang === 'ta' && loc.nameTa ? loc.nameTa : loc.name) : '-'}
          </p>
          <div className="row-wrap">
            <span className="badge badge-primary">{t(`items.category.${item.category}`)}</span>
            <span className={`badge ${item.status === 'in_use' ? 'badge-ok' : 'badge-warn'}`}>{t(`items.status.${item.status}`)}</span>
            {item.price != null && <span className="badge badge-neutral">Paid ₹{item.price.toLocaleString('en-IN')}</span>}
            {item.currentEstimatedValue != null && (
              <span className="badge badge-info">Est. ₹{item.currentEstimatedValue.toLocaleString('en-IN')} ({t('common.userEstimate')})</span>
            )}
          </div>
          <div className="xs muted mono">
            Serial (decrypted locally): {item.serialNumber || '-'} · GSTIN: {item.gstNumber || '-'}
          </div>
        </div>
        {qrUrl && (
          <div className="qr-box">
            <img src={qrUrl} alt="Item QR label" width={96} height={96} />
            <span className="xs mono">{item.id.slice(-8)}</span>
          </div>
        )}
      </div>

      {/* Repeat failure factual note */}
      {repeat.isRepeatedFailure && (
        <div className="card-alert stack-sm">
          <div className="row">
            <IconAlert size={18} />
            <strong>Repeated service history noted</strong>
          </div>
          <p className="small secondary">{repeat.summary}</p>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenRepairHelper(item.id)}>
              Compare repair vs replace
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setShowClaimModal(true)}>
              Prepare claim kit
            </button>
          </div>
        </div>
      )}

      {/* Coverage Today */}
      <section className="card stack-sm">
        <div className="row-between">
          <h2>Coverage today (stored records)</h2>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowAddWarranty((v) => !v)}>
            + Warranty
          </button>
        </div>
        <div className="disclaimer-note">{coverage.disclaimer}</div>

        {coverage.active.map((ev) => (
          <div key={ev.warranty.id} className="card-tint stack-sm">
            <div className="row-between">
              <strong>{ev.warranty.type}{ev.warranty.componentName ? ` — ${ev.warranty.componentName}` : ''} ({ev.warranty.provider})</strong>
              <span className={`badge ${ev.status === 'expiring_soon' ? 'badge-warn' : 'badge-ok'}`}>
                {ev.effectiveEndDate ? `Ends ${ev.effectiveEndDate} (${ev.daysRemaining}d)` : 'Lifetime'}
              </span>
            </div>
            <p className="xs secondary">{ev.derivation}</p>
            {ev.warranty.termsSummary && <p className="xs muted">{ev.warranty.termsSummary}</p>}
          </div>
        ))}
        {coverage.expired.map((ev) => (
          <div key={ev.warranty.id} className="card-muted stack-sm">
            <div className="row-between">
              <span>{ev.warranty.type}{ev.warranty.componentName ? ` — ${ev.warranty.componentName}` : ''} ({ev.warranty.provider})</span>
              <span className="badge badge-neutral">Expired {ev.effectiveEndDate}</span>
            </div>
            <p className="xs muted">{ev.derivation}</p>
          </div>
        ))}

        {showAddWarranty && (
          <form className="card-muted stack-sm" onSubmit={handleAddWarranty}>
            <div className="grid-3">
              <select className="select" value={wType} onChange={(e) => setWType(e.target.value as WarrantyType)}>
                <option value="product">Product warranty</option>
                <option value="component">Component warranty</option>
                <option value="extended">Extended plan</option>
                <option value="retailer">Retailer warranty</option>
                <option value="credit_card">Credit card protection</option>
              </select>
              <input className="input" value={wProvider} onChange={(e) => setWProvider(e.target.value)} placeholder="Provider" required />
              <select className="select" value={wRule} onChange={(e) => setWRule(e.target.value as WarrantyStartRule)}>
                <option value="purchase_date">Start: Purchase date</option>
                <option value="installation_date">Start: Installation date</option>
                <option value="custom_date">Start: Custom date</option>
              </select>
              <input className="input" type="number" min="1" value={wMonths} onChange={(e) => setWMonths(e.target.value)} placeholder="Duration (months)" />
              {wType === 'component' && <input className="input" value={wComp} onChange={(e) => setWComp(e.target.value)} placeholder="Component (e.g. Compressor)" />}
              <input className="input" value={wTerms} onChange={(e) => setWTerms(e.target.value)} placeholder="Terms / exclusions summary" />
            </div>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>Save warranty</button>
          </form>
        )}
      </section>

      {/* Service & Repair Log */}
      <section className="card stack-sm">
        <div className="row-between">
          <h2>Service &amp; repair log ({itemLogs.length})</h2>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onOpenRepairHelper(item.id)}>
              Repair vs replace →
            </button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowAddService((v) => !v)}>
              + Log repair
            </button>
          </div>
        </div>
        {itemLogs.map((l) => (
          <div key={l.id} className="list-row">
            <div>
              <div className="small" style={{ fontWeight: 600 }}>
                {l.complaintDate} · {l.diagnosis || 'Service visit'} {l.ticketNumber ? `(${l.ticketNumber})` : ''}
              </div>
              <div className="xs muted">{l.serviceCentre || l.channel} · {l.partsReplaced || 'No parts noted'}</div>
            </div>
            <span className={`badge ${l.wasCharged ? 'badge-warn' : 'badge-ok'}`}>
              {l.wasCharged ? `₹${l.costPaid}` : 'Free'}
            </span>
          </div>
        ))}
        {itemLogs.length === 0 && <p className="small muted">No service history logged yet.</p>}

        {showAddService && (
          <form className="card-muted stack-sm" onSubmit={handleAddService}>
            <div className="grid-3">
              <input className="input" type="date" value={sDate} onChange={(e) => setSDate(e.target.value)} />
              <select className="select" value={sChannel} onChange={(e) => setSChannel(e.target.value as ComplaintChannel)}>
                <option value="app">App</option>
                <option value="phone">Phone</option>
                <option value="website">Website</option>
                <option value="email">Email</option>
                <option value="walk_in">Walk-in</option>
              </select>
              <input className="input" value={sTicket} onChange={(e) => setSTicket(e.target.value)} placeholder="Ticket #" />
              <input className="input" value={sDiag} onChange={(e) => setSDiag(e.target.value)} placeholder="Diagnosis / issue" />
              <input className="input" type="number" min="0" value={sCost} onChange={(e) => setSCost(e.target.value)} placeholder="Cost paid (INR)" />
              <label className="checkbox-row small">
                <input type="checkbox" checked={sCharged} onChange={(e) => setSCharged(e.target.checked)} />
                Charged (uncheck if free)
              </label>
            </div>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>Save service log</button>
          </form>
        )}
      </section>

      {/* Documents */}
      <section className="card stack-sm">
        <h2>Attached documents ({itemDocs.length})</h2>
        {itemDocs.length === 0 ? (
          <p className="small muted">No invoices, manuals, or warranty cards attached yet. Edit the item to scan/upload.</p>
        ) : (
          <div className="grid-2">
            {itemDocs.map((d) => (
              <div key={d.id} className="card-muted stack-sm">
                <div className="row-between">
                  <strong className="small">{d.title}</strong>
                  <span className="badge badge-neutral">{d.kind}</span>
                </div>
                {d.previewDataUrl && (
                  <img src={d.previewDataUrl} alt={d.title} style={{ width: '100%', maxHeight: 160, objectFit: 'contain', borderRadius: 8, background: '#fff' }} />
                )}
                <div className="xs muted">
                  {Math.round(d.sizeBytes / 1024)} KB · {d.exifStripped ? 'EXIF stripped' : 'Original'}
                  {d.isLowContrastThermal ? ' · Low-contrast receipt warning' : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Lending, Resale Checklist & E-waste */}
      <div className="grid-2">
        <section className="card stack-sm">
          <div className="row-between">
            <h3>Lending tracker</h3>
            {item.status === 'lent_out' ? (
              <button type="button" className="btn btn-sm btn-primary" onClick={handleMarkReturned}>Mark returned</button>
            ) : (
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowLendForm((v) => !v)}>Lend item</button>
            )}
          </div>
          {item.lending && (
            <p className="small secondary">
              Lent to <strong>{item.lending.borrowerName}</strong> on {item.lending.lentDate}
              {item.lending.expectedReturnDate ? ` (due ${item.lending.expectedReturnDate})` : ''}.
            </p>
          )}
          {showLendForm && (
            <form className="stack-sm" onSubmit={handleSaveLending}>
              <input className="input" value={borrower} onChange={(e) => setBorrower(e.target.value)} placeholder="Borrower name" required />
              <input className="input" value={borrowerPhone} onChange={(e) => setBorrowerPhone(e.target.value)} placeholder="WhatsApp phone (optional)" />
              <input className="input" type="date" value={returnDue} onChange={(e) => setReturnDue(e.target.value)} />
              <button type="submit" className="btn btn-sm btn-primary">Save lending</button>
            </form>
          )}
        </section>

        <section className="card stack-sm">
          <div className="row-between">
            <h3>Resale, gifting &amp; e-waste</h3>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowResale((v) => !v)}>
              {showResale ? 'Hide' : 'Open checklist'}
            </button>
          </div>
          {showResale && (
            <div className="stack-sm">
              <p className="xs muted">Before you sell, gift, or recycle:</p>
              {RESALE_CHECKLIST_LABELS.map((c) => (
                <label key={c.key} className="checkbox-row small">
                  <input
                    type="checkbox"
                    checked={!!item.resale?.[c.key]}
                    onChange={() => handleToggleResaleKey(c.key)}
                  />
                  {lang === 'ta' ? c.ta : c.en}
                </label>
              ))}
              <div className="divider" />
              <div className="row-wrap">
                <select className="select" value={disposalMethod} onChange={(e) => setDisposalMethod(e.target.value as DisposalRecord['method'])}>
                  <option value="ewaste_authorized">Authorized e-waste recycler</option>
                  <option value="returned_brand">Returned to brand take-back</option>
                  <option value="donated">Donated</option>
                  <option value="recycled">Recycled</option>
                </select>
                <input className="input" value={disposalChannel} onChange={(e) => setDisposalChannel(e.target.value)} placeholder="Recycler / buyer note" />
                <button type="button" className="btn btn-sm btn-secondary" onClick={handleSaveDisposal}>Log disposal</button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Claim Kit Modal */}
      {showClaimModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet stack">
            <div className="row-between">
              <h2>Claim kit — {item.name}</h2>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowClaimModal(false)}>
                {t('common.close')}
              </button>
            </div>
            <div className="disclaimer-note">{claimKit.disclaimer}</div>
            <div className="field">
              <label htmlFor="ck-fault">Fault description</label>
              <textarea id="ck-fault" className="textarea" value={faultDesc} onChange={(e) => setFaultDesc(e.target.value)} placeholder="Describe the issue factually..." />
            </div>
            <div className="field">
              <label htmlFor="ck-msg">Editable cover message ({lang === 'ta' ? 'தமிழ்' : 'English'})</label>
              <textarea id="ck-msg" className="textarea" style={{ minHeight: 190 }} readOnly value={claimKit.coverMessage} />
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const pdf = generateClaimKitPdf({
                    item,
                    warranties,
                    serviceLogs,
                    documents,
                    brandContact: brandMatch,
                    faultDescription: faultDesc,
                    customerName: ownerName,
                    lang,
                    today,
                  });
                  pdf.save(`claim-kit-${item.id}.pdf`);
                }}
              >
                <IconDownload size={16} /> Download PDF
              </button>
              <a className="btn btn-secondary" href={claimKit.whatsappUrl} target="_blank" rel="noopener noreferrer">
                Open WhatsApp
              </a>
              <a className="btn btn-secondary" href={claimKit.mailtoUrl}>
                Open Email
              </a>
              <button type="button" className="btn btn-ghost" onClick={() => navigator.clipboard?.writeText(claimKit.coverMessage)}>
                {t('common.copy')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
