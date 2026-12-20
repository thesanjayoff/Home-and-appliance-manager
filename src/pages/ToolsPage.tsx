import React, { useMemo, useState } from 'react';
import { dateOnly } from '@veedu/reminder-engine';
import { estimateApplianceEnergy, type TariffCode } from '@veedu/tariff-engine';
import { APP_CONFIG } from '../config';
import { db } from '../db/db';
import { randomId } from '../db/crypto';
import { useI18n } from '../i18n';
import { answerFromStructuredRecords, loadAiSettings, redactPersonalData, saveAiSettings, summarizeTermsLocally } from '../lib/ai';
import { compareRepairVsReplace, computeCostOfOwnership } from '../lib/decisions';
import { computeHandoverHash, generateHandoverPdf, generateInsurancePackPdf } from '../lib/handover';
import { buildQrPayload, parseQrPayload } from '../lib/qr';
import { createSharedLink } from '../lib/security';
import type {
  AmcContract,
  BrandContact,
  DocumentAttachment,
  Item,
  LocationNode,
  MovingBox,
  RentalHandover,
  ServiceLog,
  Warranty,
} from '../types';
import { IconCheck, IconDownload, IconPlus, IconQr, IconSparkle } from '../components/Icons';

type ToolTab = 'decisions' | 'energy' | 'handover' | 'moving' | 'insurance' | 'qr' | 'brands' | 'ai' | 'eval';

interface ToolsPageProps {
  initialTab?: string;
  initialItemId?: string;
  items: Item[];
  locations: LocationNode[];
  documents: DocumentAttachment[];
  warranties: Warranty[];
  amcs: AmcContract[];
  serviceLogs: ServiceLog[];
  brands: BrandContact[];
  handovers: RentalHandover[];
  movingBoxes: MovingBox[];
  onOpenItem: (itemId: string) => void;
}

export const ToolsPage: React.FC<ToolsPageProps> = ({
  initialTab,
  initialItemId,
  items,
  locations,
  documents,
  warranties,
  amcs,
  serviceLogs,
  brands,
  handovers,
  movingBoxes,
  onOpenItem,
}) => {
  const { t, lang } = useI18n();
  const today = dateOnly(new Date());
  const activeItems = items.filter((i) => !i.deletedAt);

  const [tab, setTab] = useState<ToolTab>(
    (['decisions', 'energy', 'handover', 'moving', 'insurance', 'qr', 'brands', 'ai', 'eval'].includes(initialTab || '')
      ? (initialTab as ToolTab)
      : 'decisions'),
  );
  const [selectedItemId, setSelectedItemId] = useState(
    initialItemId || activeItems.find((i) => i.name.includes('Washing Machine'))?.id || activeItems[0]?.id || '',
  );
  const [nextRepairCost, setNextRepairCost] = useState('4900');
  const [replacementCost, setReplacementCost] = useState('32000');
  const [replacementWatts, setReplacementWatts] = useState('1200');
  const [tariffCode, setTariffCode] = useState<TariffCode>('TN_LT_IA');

  const [lossSummary, setLossSummary] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [qrResult, setQrResult] = useState('');

  const [boxLabel, setBoxLabel] = useState('');
  const [boxContents, setBoxContents] = useState('');
  const [boxFragile, setBoxFragile] = useState(false);

  const [brandName, setBrandName] = useState('');
  const [brandPhone, setBrandPhone] = useState('');
  const [brandWeb, setBrandWeb] = useState('');

  const [aiSettings, setAiSettings] = useState(loadAiSettings);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState<{ answer: string; citations: string[]; label: string } | null>(null);
  const [docTermsInput, setDocTermsInput] = useState('');

  const selectedItem = activeItems.find((i) => i.id === selectedItemId) || activeItems[0];
  const decision = useMemo(() => {
    if (!selectedItem) return null;
    return compareRepairVsReplace({
      item: selectedItem,
      warranties,
      amcs,
      serviceLogs,
      nextRepairCost: Number(nextRepairCost) || 0,
      replacementCost: Number(replacementCost) || 1,
      replacementPowerWatts: Number(replacementWatts) || undefined,
      tariffCode,
      today,
    });
  }, [selectedItem, warranties, amcs, serviceLogs, nextRepairCost, replacementCost, replacementWatts, tariffCode, today]);

  const coo = useMemo(() => computeCostOfOwnership(activeItems, serviceLogs, amcs, tariffCode), [activeItems, serviceLogs, amcs, tariffCode]);

  const energyList = useMemo(() => {
    return activeItems
      .filter((i) => i.powerWatts && i.dailyUsageHours)
      .map((i) => ({
        item: i,
        est: estimateApplianceEnergy({ powerWatts: i.powerWatts!, dailyHours: i.dailyUsageHours!, code: tariffCode }),
      }))
      .sort((a, b) => b.est.annualKwh - a.est.annualKwh);
  }, [activeItems, tariffCode]);

  const handleResolveQr = () => {
    const parsed = parseQrPayload(qrInput);
    if (!parsed) {
      setQrResult('Could not recognize QR payload. Expected format VEEDU:ITEM:<id>, VEEDU:LOCATION:<id>, or VEEDU:BOX:<id>.');
      return;
    }
    if (parsed.kind === 'item') {
      const found = items.find((i) => i.id === parsed.id);
      if (found) {
        onOpenItem(found.id);
        return;
      }
    }
    setQrResult(`Decoded ${parsed.kind} → ${parsed.id}`);
  };

  const handleAddBox = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boxLabel.trim()) return;
    const id = randomId('box');
    const now = new Date().toISOString();
    await db.movingBoxes.put({
      id,
      label: boxLabel.trim(),
      qrCode: buildQrPayload('box', id),
      sourceRoom: 'Living Room',
      destinationRoom: 'Living Room',
      contents: boxContents.split(',').map((s) => s.trim()).filter(Boolean),
      fragile: boxFragile,
      unpacked: false,
      createdAt: now,
      updatedAt: now,
    });
    setBoxLabel('');
    setBoxContents('');
  };

  const handleConfirmHandover = async (ho: RentalHandover, party: 'landlord' | 'tenant') => {
    const now = new Date().toISOString();
    const updated: RentalHandover = {
      ...ho,
      landlordConfirmedAt: party === 'landlord' ? now : ho.landlordConfirmedAt,
      tenantConfirmedAt: party === 'tenant' ? now : ho.tenantConfirmedAt,
      updatedAt: now,
    };
    updated.sha256Hash = await computeHandoverHash(updated);
    await db.handovers.put(updated);
  };

  const handleIssueHandoverLink = async (ho: RentalHandover) => {
    const link = createSharedLink('handover', ho.id, `Handover ${ho.date}`, 72);
    await db.sharedLinks.put(link);
    await db.handovers.update(ho.id, { shareToken: link.token, updatedAt: new Date().toISOString() });
  };

  const handleAddBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim()) return;
    const now = new Date().toISOString();
    await db.brands.put({
      id: randomId('br'),
      brand: brandName.trim(),
      customerCarePhone: brandPhone.trim() || undefined,
      website: brandWeb.trim() || undefined,
      lastVerifiedDate: today,
      createdAt: now,
      updatedAt: now,
    });
    setBrandName('');
    setBrandPhone('');
    setBrandWeb('');
  };

  const tabs: Array<[ToolTab, string]> = [
    ['decisions', t('tools.tabDecisions')],
    ['energy', t('tools.tabEnergy')],
    ['handover', t('tools.tabHandover')],
    ['moving', t('tools.tabMoving')],
    ['insurance', t('tools.tabInsurance')],
    ['qr', t('tools.tabQr')],
    ['brands', t('tools.tabBrands')],
    ['ai', t('tools.tabAi')],
    ['eval', t('tools.tabEval')],
  ];

  return (
    <div className="stack">
      <h1>{t('tools.title')}</h1>

      <div className="seg-bar" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" className="seg-btn" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'decisions' && (
        <div className="stack">
          <div className="card stack-sm">
            <h2>Repair vs replace comparison</h2>
            <p className="xs muted">All inputs are transparent user estimates — never pushes a purchase.</p>
            <div className="grid-2">
              <div className="field">
                <label htmlFor="rr-item">Select appliance</label>
                <select id="rr-item" className="select" value={selectedItemId} onChange={(e) => setSelectedItemId(e.target.value)}>
                  {activeItems.map((i) => (
                    <option key={i.id} value={i.id}>{i.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="rr-tariff">Electricity tariff</label>
                <select id="rr-tariff" className="select" value={tariffCode} onChange={(e) => setTariffCode(e.target.value as TariffCode)}>
                  <option value="TN_LT_IA">Tamil Nadu Domestic (LT-IA)</option>
                  <option value="TN_LT_V">Tamil Nadu Commercial (LT-V)</option>
                  <option value="CUSTOM_FLAT">Custom flat rate (₹7.50/kWh)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="rr-rep">Next repair quote (INR)</label>
                <input id="rr-rep" className="input" type="number" value={nextRepairCost} onChange={(e) => setNextRepairCost(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="rr-new">Replacement estimate (INR)</label>
                <input id="rr-new" className="input" type="number" value={replacementCost} onChange={(e) => setReplacementCost(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="rr-w">Replacement power rating (W, optional)</label>
                <input id="rr-w" className="input" type="number" value={replacementWatts} onChange={(e) => setReplacementWatts(e.target.value)} />
              </div>
            </div>
          </div>

          {decision && (
            <div className="card stack-sm">
              <div className="grid-4">
                <div className="card-muted">
                  <div className="xs muted">Age / Lifetime</div>
                  <strong>{decision.ageYears} / {decision.expectedLifetimeYears} yrs</strong>
                </div>
                <div className="card-muted">
                  <div className="xs muted">Past repairs paid</div>
                  <strong>₹{decision.cumulativeRepairCost.toLocaleString('en-IN')}</strong>
                </div>
                <div className="card-muted">
                  <div className="xs muted">Next repair % of new</div>
                  <strong>{decision.repairToReplacementPct}%</strong>
                </div>
                <div className="card-muted">
                  <div className="xs muted">Est. energy delta/yr</div>
                  <strong>{decision.annualEnergySavingsEst != null ? `₹${decision.annualEnergySavingsEst}` : '—'}</strong>
                </div>
              </div>
              <div className="card-tint small">{decision.neutralSummary}</div>
              <ul className="xs secondary" style={{ margin: 0, paddingLeft: 18 }}>
                {decision.assumptions.map((a) => <li key={a}>{a}</li>)}
              </ul>
              <p className="xs muted">{decision.disclaimer}</p>
            </div>
          )}
        </div>
      )}

      {tab === 'energy' && (
        <div className="stack">
          <div className="card stack-sm">
            <div className="row-between">
              <div>
                <h2>Total cost of ownership (all items)</h2>
                <p className="xs muted">Purchase + charged repairs + AMC share + estimated annual energy (not measured consumption).</p>
              </div>
              <div className="stat-value">₹{coo.grandTotal.toLocaleString('en-IN')}</div>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Appliance</th><th>Power</th><th>Est. kWh/yr</th><th>Est. Cost/yr</th></tr>
                </thead>
                <tbody>
                  {energyList.map(({ item, est }) => (
                    <tr key={item.id}>
                      <td><strong>{item.name}</strong></td>
                      <td>{est.powerWatts}W × {est.dailyHours}h</td>
                      <td>{est.annualKwh}</td>
                      <td>₹{est.estimatedAnnualCost.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="xs muted">
              Tariff engine reused from Minkattanam reference ({APP_CONFIG.electricityEstimatorUrl}). Verify bills with your utility.
            </p>
          </div>
        </div>
      )}

      {tab === 'handover' && (
        <div className="stack">
          <div className="disclaimer-note">
            Mutual handover documentation with timestamped confirmations and SHA-256 hash. Not legal advice.
          </div>
          {handovers.filter((h) => !h.deletedAt).map((ho) => {
            const prop = locations.find((l) => l.id === ho.propertyId)?.name || 'Rental unit';
            return (
              <div key={ho.id} className="card stack-sm">
                <div className="row-between">
                  <div>
                    <h3>{prop} — {ho.kind === 'move_in' ? 'Move-in' : 'Move-out'}</h3>
                    <div className="xs muted">{ho.date} · Landlord: {ho.landlordName} · Tenant: {ho.tenantName}</div>
                  </div>
                  <span className="badge badge-ok">{ho.rows.length} rows</span>
                </div>
                <div className="xs secondary">
                  Meters — Electricity: {ho.electricityReading || '-'} · Water: {ho.waterReading || '-'} · Gas: {ho.gasReading || '-'}
                </div>
                <div className="xs mono muted" style={{ wordBreak: 'break-all' }}>
                  SHA-256: {ho.sha256Hash || 'Pending'}
                </div>
                {ho.shareToken && (
                  <div className="xs muted mono">Share token (72h expiring, revocable in Settings): {ho.shareToken.slice(0, 18)}…</div>
                )}
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleConfirmHandover(ho, 'landlord')}>
                    Confirm landlord
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleConfirmHandover(ho, 'tenant')}>
                    Confirm tenant
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleIssueHandoverLink(ho)}>
                    Create expiring link
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={async () => {
                      const pdf = await generateHandoverPdf(ho, prop);
                      pdf.save(`handover-${ho.id}.pdf`);
                    }}
                  >
                    <IconDownload size={15} /> Download PDF
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'moving' && (
        <div className="stack">
          <form className="card stack-sm" onSubmit={handleAddBox}>
            <h3>Add QR-labelled moving box</h3>
            <div className="grid-2">
              <input className="input" value={boxLabel} onChange={(e) => setBoxLabel(e.target.value)} placeholder="e.g. Bedroom — Linens" required />
              <input className="input" value={boxContents} onChange={(e) => setBoxContents(e.target.value)} placeholder="Contents (comma-separated)" />
            </div>
            <label className="checkbox-row small">
              <input type="checkbox" checked={boxFragile} onChange={(e) => setBoxFragile(e.target.checked)} /> Fragile box
            </label>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>
              <IconPlus size={15} /> Add box
            </button>
          </form>
          <div className="grid-2">
            {movingBoxes.filter((b) => !b.deletedAt).map((box) => (
              <div key={box.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{box.label}</strong>
                  <div className="row">
                    {box.fragile && <span className="badge badge-danger">Fragile</span>}
                    <span className={`badge ${box.unpacked ? 'badge-ok' : 'badge-warn'}`}>{box.unpacked ? 'Unpacked' : 'Packed'}</span>
                  </div>
                </div>
                <div className="xs muted">{box.sourceRoom} → {box.destinationRoom} · {box.contents.join(', ')}</div>
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => db.movingBoxes.update(box.id, { unpacked: !box.unpacked, updatedAt: new Date().toISOString() })}
                >
                  <IconCheck size={15} /> Mark {box.unpacked ? 'packed' : 'unpacked'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'insurance' && (
        <div className="card stack">
          <h2>Offline insurance &amp; loss claim packs</h2>
          <p className="small secondary">
            Export a complete inventory snapshot (values labelled as user estimates, purchase proof counts, serial numbers) completely offline for emergencies.
          </p>
          <div className="field">
            <label htmlFor="ins-loss">Loss event / timeline summary (for claim support pack)</label>
            <textarea id="ins-loss" className="textarea" value={lossSummary} onChange={(e) => setLossSummary(e.target.value)} placeholder="e.g. Water leakage in living room on 2026-12-18 affecting TV and sofa." />
          </div>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => generateInsurancePackPdf(activeItems, locations, warranties, documents, 'inventory').save('veedu-insurance-inventory.pdf')}
            >
              <IconDownload size={16} /> Export inventory PDF
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => generateInsurancePackPdf(activeItems, locations, warranties, documents, 'loss_claim', lossSummary).save('veedu-loss-claim-pack.pdf')}
            >
              <IconDownload size={16} /> Emergency loss claim PDF
            </button>
          </div>
        </div>
      )}

      {tab === 'qr' && (
        <div className="card stack-sm">
          <div className="row"><IconQr size={20} /><h2>QR / barcode label lookup</h2></div>
          <p className="small secondary">Paste or scan a room, box, or item QR payload (e.g. <span className="mono">VEEDU:ITEM:demo_item_01</span>) to jump straight to that record.</p>
          <div className="row">
            <input className="input mono" value={qrInput} onChange={(e) => setQrInput(e.target.value)} placeholder="VEEDU:ITEM:demo_item_01" />
            <button type="button" className="btn btn-primary" onClick={handleResolveQr}>Open</button>
          </div>
          {qrResult && <div className="card-tint small">{qrResult}</div>}
        </div>
      )}

      {tab === 'brands' && (
        <div className="stack">
          <div className="disclaimer-note">
            User-maintained directory. Never scraped. Always confirm customer care numbers and service centres on the brand's official website.
          </div>
          <div className="grid-2">
            {brands.map((b) => (
              <div key={b.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{b.brand}</strong>
                  <span className="xs muted">Verified: {b.lastVerifiedDate}</span>
                </div>
                <div className="small">{b.customerCarePhone || '-'}</div>
                {b.website && <a className="xs" href={b.website} target="_blank" rel="noopener noreferrer">{b.website}</a>}
                {b.notes && <p className="xs muted">{b.notes}</p>}
              </div>
            ))}
          </div>
          <form className="card stack-sm" onSubmit={handleAddBrand}>
            <h3>Add brand contact</h3>
            <div className="grid-3">
              <input className="input" value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Brand name" required />
              <input className="input" value={brandPhone} onChange={(e) => setBrandPhone(e.target.value)} placeholder="Support phone" />
              <input className="input" value={brandWeb} onChange={(e) => setBrandWeb(e.target.value)} placeholder="https://official-site" />
            </div>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>Save contact</button>
          </form>
        </div>
      )}

      {tab === 'ai' && (
        <div className="card stack">
          <div className="row-between">
            <div className="row"><IconSparkle size={20} /><h2>Optional AI assistant</h2></div>
            <span className={`badge ${aiSettings.enabled ? 'badge-warn' : 'badge-ok'}`}>
              {aiSettings.enabled ? 'Enabled (local mode)' : 'Off by default'}
            </span>
          </div>
          <p className="small secondary">
            Dates and amounts always come from your structured records — never invented by a model. Personal identifiers (phone, email, GSTIN) are redacted before any optional prompt leaves the device. Documents are treated as untrusted text.
          </p>
          <label className="checkbox-row small">
            <input
              type="checkbox"
              checked={aiSettings.enabled}
              onChange={(e) => {
                const next = { ...aiSettings, enabled: e.target.checked };
                setAiSettings(next);
                saveAiSettings(next);
              }}
            />
            Enable local grounded Q&amp;A and terms summarizer
          </label>
          {aiSettings.enabled && (
            <div className="stack">
              <div className="field">
                <label htmlFor="ai-q">Ask from your records</label>
                <div className="row">
                  <input id="ai-q" className="input" value={aiQuestion} onChange={(e) => setAiQuestion(e.target.value)} placeholder="When does my fridge warranty end?" />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setAiAnswer(answerFromStructuredRecords(redactPersonalData(aiQuestion), activeItems, warranties, serviceLogs, today, lang))}
                  >
                    Ask
                  </button>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ai-doc">Summarize pasted warranty text (untrusted input sanitized)</label>
                <textarea id="ai-doc" className="textarea" value={docTermsInput} onChange={(e) => setDocTermsInput(e.target.value)} placeholder="Paste excerpt from warranty card..." />
                <button
                  type="button"
                  className="btn btn-sm btn-secondary"
                  style={{ alignSelf: 'flex-start' }}
                  onClick={() => setAiAnswer(summarizeTermsLocally(docTermsInput, 'User-pasted excerpt'))}
                >
                  Summarize locally
                </button>
              </div>
              {aiAnswer && (
                <div className="card-tint stack-sm">
                  <span className="badge badge-info">{aiAnswer.label}</span>
                  <p className="small">{aiAnswer.answer}</p>
                  {aiAnswer.citations.length > 0 && (
                    <div className="xs muted">Citations: {aiAnswer.citations.join(' · ')}</div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'eval' && (
        <div className="card stack-sm">
          <h2>Built-in verification &amp; evaluation protocol</h2>
          <p className="small secondary">
            Run <span className="mono">pnpm test</span> and <span className="mono">pnpm evaluate</span> from the terminal to reproduce automated accuracy, security, CSV round-trip, and large-collection (2,000 items) performance benchmarks.
          </p>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Area</th><th>Status</th><th>How verified</th></tr></thead>
              <tbody>
                <tr><td>Warranty start rules &amp; derivation</td><td>Automated</td><td>Unit suite + synthetic real-rule matrix</td></tr>
                <tr><td>Reminder engine (date/usage/quiet/iCal)</td><td>Automated</td><td>Shared package Vitest suite</td></tr>
                <tr><td>Encryption, locks &amp; share tokens</td><td>Automated</td><td>AES-256-GCM + PBKDF2 + checksum tests</td></tr>
                <tr><td>Homebox CSV round-trip</td><td>Automated</td><td>Export → parse → map → import parity</td></tr>
                <tr><td>200-doc OCR &amp; 10-household 3-month study</td><td>Field protocol</td><td>Documented honestly in README</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
