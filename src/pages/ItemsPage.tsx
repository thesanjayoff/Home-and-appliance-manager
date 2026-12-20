import React, { useMemo, useState } from 'react';
import { dateOnly } from '@veedu/reminder-engine';
import { db } from '../db/db';
import { randomId } from '../db/crypto';
import { logAudit } from '../db/repo';
import { useI18n } from '../i18n';
import { exportHomeboxCsv, exportItemsToXlsxBytes, importItemsFromMappedRows, inferMapping, parseCsvRows, parseXlsxRows } from '../lib/csv';
import { buildQrPayload, renderPrintableLabelsHtml } from '../lib/qr';
import { canMemberViewItem } from '../lib/sharing';
import { getCoverageToday } from '../lib/warranty';
import type {
  DocumentAttachment,
  FamilyMember,
  Item,
  ItemCategory,
  LocationNode,
  Warranty,
} from '../types';
import { IconBox, IconDownload, IconLock, IconPlus, IconQr, IconSearch } from '../components/Icons';

interface ItemsPageProps {
  items: Item[];
  locations: LocationNode[];
  documents: DocumentAttachment[];
  warranties: Warranty[];
  activeMember?: FamilyMember;
  valuablesUnlocked: boolean;
  onRequestUnlockValuables: () => void;
  onAddItem: (bulk?: boolean, defaultLocId?: string) => void;
  onOpenItem: (itemId: string) => void;
}

const CATEGORIES: ItemCategory[] = [
  'kitchen', 'cooling_heating', 'electronics', 'furniture', 'tools',
  'vehicle_accessories', 'jewellery_valuables', 'documents', 'consumables',
];

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ItemsPage: React.FC<ItemsPageProps> = ({
  items,
  locations,
  documents,
  warranties,
  activeMember,
  valuablesUnlocked,
  onRequestUnlockValuables,
  onAddItem,
  onOpenItem,
}) => {
  const { t, lang } = useI18n();
  const today = dateOnly(new Date());

  const [view, setView] = useState<'list' | 'gallery' | 'rooms' | 'valuation'>('list');
  const [search, setSearch] = useState('');
  const [filterRoom, setFilterRoom] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterBrand, setFilterBrand] = useState('');
  const [filterWarranty, setFilterWarranty] = useState('');
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvStatus, setCsvStatus] = useState('');
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomKind, setNewRoomKind] = useState<LocationNode['kind']>('room');
  const [newRoomParent, setNewRoomParent] = useState('loc_home');

  const locMap = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations]);
  const ocrByItem = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of documents) {
      if (!d.deletedAt && d.itemId && d.ocrText) {
        map.set(d.itemId, `${map.get(d.itemId) || ''} ${d.ocrText}`);
      }
    }
    return map;
  }, [documents]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    for (const i of items) if (!i.deletedAt && i.brand) set.add(i.brand);
    return Array.from(set).sort();
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (item.deletedAt) return false;
      if (!canMemberViewItem(activeMember, item)) return false;
      if (filterRoom && item.locationId !== filterRoom) {
        const loc = locMap.get(item.locationId);
        if (!loc || loc.parentId !== filterRoom) return false;
      }
      if (filterCategory && item.category !== filterCategory) return false;
      if (filterBrand && item.brand !== filterBrand) return false;
      if (filterWarranty) {
        const cov = getCoverageToday(item, warranties, today);
        if (filterWarranty === 'active' && !cov.hasAnyActive) return false;
        if (filterWarranty === 'expiring' && !cov.active.some((a) => a.status === 'expiring_soon')) return false;
        if (filterWarranty === 'expired' && (cov.hasAnyActive || cov.expired.length === 0)) return false;
        if (filterWarranty === 'none' && (cov.hasAnyActive || cov.expired.length > 0)) return false;
      }
      if (q) {
        const haystack = [
          item.name,
          item.nameTa || '',
          item.brand,
          item.model,
          item.serialNumber,
          item.seller || '',
          item.invoiceNumber || '',
          item.tags.join(' '),
          ocrByItem.get(item.id) || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, activeMember, filterRoom, filterCategory, filterBrand, filterWarranty, search, locMap, warranties, ocrByItem, today]);

  const firstPhotoByItem = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of documents) {
      if (!d.deletedAt && d.itemId && d.previewDataUrl && !m.has(d.itemId)) {
        m.set(d.itemId, d.previewDataUrl);
      }
    }
    return m;
  }, [documents]);

  const valuationByCategory = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const i of visibleItems) {
      if (i.category === 'jewellery_valuables' && !valuablesUnlocked) continue;
      totals[i.category] = (totals[i.category] ?? 0) + (i.currentEstimatedValue ?? i.price ?? 0) * (i.quantity || 1);
    }
    return Object.entries(totals).sort((a, b) => b[1] - a[1]);
  }, [visibleItems, valuablesUnlocked]);

  const totalEstValue = valuationByCategory.reduce((s, [, v]) => s + v, 0);

  const handlePrintLabels = async (targetItems: Item[]) => {
    const html = await renderPrintableLabelsHtml(
      targetItems.slice(0, 60).map((it) => ({
        title: it.name,
        subtitle: locMap.get(it.locationId)?.name || '',
        payload: it.qrCode,
      })),
    );
    const w = window.open('', '_blank');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.print();
    }
  };

  const handleExportHomebox = () => {
    const csv = exportHomeboxCsv(items, locations);
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'veedu-homebox-export.csv');
    setCsvStatus('Exported Homebox-compatible CSV.');
  };

  const handleExportXlsx = () => {
    const bytes = exportItemsToXlsxBytes(items, locations);
    downloadBlob(new Blob([bytes.buffer as ArrayBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'veedu-inventory.xlsx');
    setCsvStatus('Exported Excel (.xlsx) workbook.');
  };

  const handleImportFile = async (file: File) => {
    try {
      const lower = file.name.toLowerCase();
      const rows = lower.endsWith('.xlsx') || lower.endsWith('.xls')
        ? parseXlsxRows(await file.arrayBuffer())
        : parseCsvRows(await file.text());
      if (rows.length < 2) {
        setCsvStatus('File has no data rows.');
        return;
      }
      const mapping = inferMapping(rows[0]);
      const result = importItemsFromMappedRows(rows.slice(1), mapping, locations);
      if (result.newLocations.length) await db.locations.bulkPut(result.newLocations);
      if (result.items.length) await db.items.bulkPut(result.items);
      await logAudit('create', 'import', file.name, `Imported ${result.items.length} items from ${file.name}`);
      setCsvStatus(`Imported ${result.items.length} items (${result.newLocations.length} new locations).`);
    } catch (err) {
      setCsvStatus(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim()) return;
    const id = randomId('loc');
    const now = new Date().toISOString();
    await db.locations.put({
      id,
      name: newRoomName.trim(),
      kind: newRoomKind,
      parentId: newRoomKind === 'property' ? null : newRoomParent || null,
      qrCode: buildQrPayload('location', id),
      createdAt: now,
      updatedAt: now,
    });
    setNewRoomName('');
  };

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1>{t('items.title')}</h1>
          <p className="small muted">{visibleItems.length} items</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => setShowCsvModal(true)}>
            <IconDownload size={16} /> {t('items.importExport')}
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => handlePrintLabels(visibleItems)}>
            <IconQr size={16} /> {t('items.qrLabels')}
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => onAddItem(true, filterRoom || undefined)}>
            {t('items.bulkCapture')}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onAddItem(false, filterRoom || undefined)}>
            <IconPlus size={16} /> {t('items.addItem')}
          </button>
        </div>
      </div>

      <div className="seg-bar" role="tablist">
        {(['list', 'gallery', 'rooms', 'valuation'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            className="seg-btn"
            role="tab"
            aria-selected={view === tab}
            onClick={() => setView(tab)}
          >
            {t(`items.${tab}`)}
          </button>
        ))}
      </div>

      {view !== 'rooms' && (
        <div className="card stack-sm">
          <div style={{ position: 'relative' }}>
            <IconSearch size={18} className="muted" />
            <input
              className="input"
              style={{ paddingLeft: 14 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.search')}
              aria-label={t('common.search')}
            />
          </div>
          <div className="grid-4">
            <select className="select" value={filterRoom} onChange={(e) => setFilterRoom(e.target.value)} aria-label={t('items.allRooms')}>
              <option value="">{t('items.allRooms')}</option>
              {locations.filter((l) => !l.deletedAt).map((l) => (
                <option key={l.id} value={l.id}>{lang === 'ta' && l.nameTa ? l.nameTa : l.name}</option>
              ))}
            </select>
            <select className="select" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} aria-label={t('items.allCategories')}>
              <option value="">{t('items.allCategories')}</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{t(`items.category.${c}`)}</option>
              ))}
            </select>
            <select className="select" value={filterBrand} onChange={(e) => setFilterBrand(e.target.value)} aria-label="Brand">
              <option value="">All brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
            <select className="select" value={filterWarranty} onChange={(e) => setFilterWarranty(e.target.value)} aria-label={t('items.warrantyFilter')}>
              <option value="">{t('items.warrantyFilter')}</option>
              <option value="active">{t('items.warrantyActive')}</option>
              <option value="expiring">{t('items.warrantyExpiring')}</option>
              <option value="expired">{t('items.warrantyExpired')}</option>
              <option value="none">{t('items.warrantyNone')}</option>
            </select>
          </div>
        </div>
      )}

      {!valuablesUnlocked && (filterCategory === 'jewellery_valuables' || view === 'valuation') && (
        <div className="card-warn row-between">
          <div className="row">
            <IconLock size={18} />
            <span className="small" style={{ fontWeight: 600 }}>{t('items.valuablesLocked')}</span>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onRequestUnlockValuables}>
            {t('items.unlockValuables')}
          </button>
        </div>
      )}

      {view === 'list' && (
        <div className="stack-sm">
          {visibleItems.map((item) => {
            if (item.category === 'jewellery_valuables' && !valuablesUnlocked) {
              return (
                <button key={item.id} type="button" className="list-row list-row-btn" onClick={onRequestUnlockValuables}>
                  <div className="row">
                    <div className="thumb"><IconLock size={18} /></div>
                    <div>
                      <strong>{t('items.valuablesLocked')}</strong>
                      <div className="xs muted">{t('items.category.jewellery_valuables')}</div>
                    </div>
                  </div>
                  <span className="badge badge-warn">{t('items.unlockValuables')}</span>
                </button>
              );
            }
            const cov = getCoverageToday(item, warranties, today);
            const loc = locMap.get(item.locationId);
            const photo = firstPhotoByItem.get(item.id);
            return (
              <button key={item.id} type="button" className="list-row list-row-btn" onClick={() => onOpenItem(item.id)}>
                <div className="row" style={{ minWidth: 0 }}>
                  {photo ? (
                    <img src={photo} alt="" className="thumb" />
                  ) : (
                    <div className="thumb"><IconBox size={20} /></div>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 650 }}>{lang === 'ta' && item.nameTa ? item.nameTa : item.name}</div>
                    <div className="xs muted">
                      {[item.brand, item.model].filter(Boolean).join(' ')} · {loc ? (lang === 'ta' && loc.nameTa ? loc.nameTa : loc.name) : '-'}
                    </div>
                  </div>
                </div>
                <div className="row" style={{ flexShrink: 0 }}>
                  {cov.hasAnyActive && <span className="badge badge-ok">Warranty</span>}
                  {item.status !== 'in_use' && <span className="badge badge-warn">{t(`items.status.${item.status}`)}</span>}
                  {(item.price ?? 0) > 0 && (
                    <span className="small" style={{ fontWeight: 650 }}>₹{Number(item.price).toLocaleString('en-IN')}</span>
                  )}
                </div>
              </button>
            );
          })}
          {visibleItems.length === 0 && <div className="card muted small">{t('items.noMatches')}</div>}
        </div>
      )}

      {view === 'gallery' && (
        <div className="grid-3">
          {visibleItems
            .filter((i) => i.category !== 'jewellery_valuables' || valuablesUnlocked)
            .map((item) => {
              const photo = firstPhotoByItem.get(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  className="card stack-sm"
                  style={{ textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => onOpenItem(item.id)}
                >
                  {photo ? (
                    <img src={photo} alt="" style={{ width: '100%', height: 140, objectFit: 'cover', borderRadius: 10 }} />
                  ) : (
                    <div style={{ width: '100%', height: 110, borderRadius: 10, background: 'var(--surface-muted)', display: 'grid', placeItems: 'center', color: 'var(--ink-muted)' }}>
                      <IconBox size={28} />
                    </div>
                  )}
                  <div style={{ fontWeight: 650 }}>{lang === 'ta' && item.nameTa ? item.nameTa : item.name}</div>
                  <div className="xs muted">{t(`items.category.${item.category}`)} · {item.brand}</div>
                </button>
              );
            })}
        </div>
      )}

      {view === 'rooms' && (
        <div className="stack">
          <div className="grid-2">
            {locations.filter((l) => !l.deletedAt).map((loc) => {
              const count = items.filter((i) => !i.deletedAt && i.locationId === loc.id).length;
              return (
                <button
                  key={loc.id}
                  type="button"
                  className="list-row list-row-btn"
                  onClick={() => {
                    setFilterRoom(loc.id);
                    setView('list');
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 650 }}>{lang === 'ta' && loc.nameTa ? loc.nameTa : loc.name}</div>
                    <div className="xs muted">{loc.kind}{loc.address ? ` · ${loc.address}` : ''}</div>
                  </div>
                  <span className="badge badge-primary">{count} items</span>
                </button>
              );
            })}
          </div>
          <form className="card stack-sm" onSubmit={handleAddLocation}>
            <h3>Add property, room, shelf, or container</h3>
            <div className="grid-3">
              <input className="input" value={newRoomName} onChange={(e) => setNewRoomName(e.target.value)} placeholder="e.g. Loft Box A" required />
              <select className="select" value={newRoomKind} onChange={(e) => setNewRoomKind(e.target.value as LocationNode['kind'])}>
                <option value="property">Property</option>
                <option value="room">Room</option>
                <option value="shelf">Shelf</option>
                <option value="container">Container / Box</option>
              </select>
              <select className="select" value={newRoomParent} onChange={(e) => setNewRoomParent(e.target.value)}>
                {locations.filter((l) => !l.deletedAt).map((l) => (
                  <option key={l.id} value={l.id}>Inside: {l.name}</option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>
              <IconPlus size={16} /> Add location
            </button>
          </form>
        </div>
      )}

      {view === 'valuation' && (
        <div className="card stack">
          <div className="row-between">
            <div>
              <h2>Total Estimated Replacement Value</h2>
              <p className="xs muted">{t('common.userEstimate')} — not an appraisal or insurer valuation.</p>
            </div>
            <div className="stat-value">₹{totalEstValue.toLocaleString('en-IN')}</div>
          </div>
          <div className="stack-sm">
            {valuationByCategory.map(([cat, val]) => {
              const pct = totalEstValue > 0 ? Math.round((val / totalEstValue) * 100) : 0;
              return (
                <div key={cat} className="stack-sm" style={{ gap: 4 }}>
                  <div className="row-between small">
                    <strong>{t(`items.category.${cat}`)}</strong>
                    <span>₹{val.toLocaleString('en-IN')} ({pct}%)</span>
                  </div>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showCsvModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-sheet stack">
            <div className="row-between">
              <h2>{t('items.importExport')}</h2>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setShowCsvModal(false)}>
                {t('common.close')}
              </button>
            </div>
            <p className="small secondary">
              Supports Homebox CSV import/export (`HB.*` headers), generic CSV with automatic column mapping, and Excel (`.xlsx`).
            </p>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary" onClick={handleExportHomebox}>
                Export Homebox CSV
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleExportXlsx}>
                Export Excel (.xlsx)
              </button>
              <label className="btn btn-secondary" style={{ cursor: 'pointer' }}>
                Import CSV / Excel
                <input
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  className="sr-only"
                  onChange={(e) => e.target.files?.[0] && handleImportFile(e.target.files[0])}
                />
              </label>
            </div>
            {csvStatus && <div className="card-tint small">{csvStatus}</div>}
          </div>
        </div>
      )}
    </div>
  );
};
