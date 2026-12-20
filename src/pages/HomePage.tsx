import React from 'react';
import { dateOnly } from '@veedu/reminder-engine';
import { useI18n } from '../i18n';
import { getHouseholdDigest } from '../lib/notifications';
import { detectRepeatFailure, evaluateAmcContract } from '../lib/service';
import { buildExpiryTimeline } from '../lib/warranty';
import type {
  AmcContract,
  AppReminderRecord,
  Item,
  LocationNode,
  ServiceLog,
  Warranty,
} from '../types';
import {
  IconAlert,
  IconBox,
  IconFileText,
  IconPhone,
  IconPlus,
  IconQr,
  IconShield,
} from '../components/Icons';

interface HomePageProps {
  items: Item[];
  locations: LocationNode[];
  warranties: Warranty[];
  amcs: AmcContract[];
  serviceLogs: ServiceLog[];
  reminders: AppReminderRecord[];
  guestMode: boolean;
  onAddItem: () => void;
  onOpenScanner: () => void;
  onOpenClaimKit: (itemId?: string) => void;
  onOpenEmergency: () => void;
  onOpenItem: (itemId: string) => void;
  onGoToCare: (subTab?: string) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  items,
  locations,
  warranties,
  amcs,
  serviceLogs,
  reminders,
  guestMode,
  onAddItem,
  onOpenScanner,
  onOpenClaimKit,
  onOpenEmergency,
  onOpenItem,
  onGoToCare,
}) => {
  const { t, lang } = useI18n();
  const today = dateOnly(new Date());

  const activeItems = items.filter((i) => !i.deletedAt);
  const totalValue = activeItems.reduce((sum, i) => sum + (i.currentEstimatedValue ?? i.price ?? 0) * (i.quantity || 1), 0);
  const timeline = buildExpiryTimeline(activeItems, warranties, amcs, today);
  const weeklyDigest = getHouseholdDigest(reminders, 'weekly', today);
  const dailyDigest = getHouseholdDigest(reminders, 'daily', today);

  const missedAmcs = amcs.filter((a) => !a.deletedAt).map((a) => evaluateAmcContract(a, today)).filter((s) => s.hasMissedVisits);
  const repeatFailures = activeItems
    .map((item) => ({ item, report: detectRepeatFailure(item.id, serviceLogs, today) }))
    .filter((x) => x.report.isRepeatedFailure);
  const lentItems = activeItems.filter((i) => i.status === 'lent_out' && i.lending);
  const propertyCount = locations.filter((l) => !l.deletedAt && l.kind === 'property').length;

  const activeWarrantyCount = warranties.filter((w) => !w.deletedAt).length;
  const attentionCount = weeklyDigest.overdue.length + weeklyDigest.dueNow.length + missedAmcs.length + repeatFailures.length;

  if (guestMode) {
    const guestTasks = reminders.filter((r) => !r.deletedAt && r.enabled && (r.kind === 'chore' || r.kind === 'safety')).slice(0, 8);
    return (
      <div className="stack">
        <div className="row-between">
          <h1>{t('home.upcomingCare')}</h1>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onOpenEmergency}>
            <IconPhone size={16} /> {t('home.quickEmergency')}
          </button>
        </div>
        <div className="stack-sm">
          {guestTasks.map((r) => (
            <div key={r.id} className="list-row">
              <div>
                <div style={{ fontWeight: 600 }}>{lang === 'ta' && r.titleTa ? r.titleTa : r.title}</div>
                <div className="xs muted">{r.dueDate || t('common.checkManual')}</div>
              </div>
              <span className="badge badge-primary">{r.kind}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="row-between">
        <div>
          <h1>{t('home.greeting')}</h1>
          <p className="small muted">{propertyCount} properties · {activeItems.length} items tracked</p>
        </div>
      </div>

      <div className="privacy-strip">
        <IconShield size={17} />
        <span>{t('common.encryptedLocal')}</span>
      </div>

      {/* Summary metrics */}
      <div className="grid-4">
        <div className="stat-card">
          <span className="stat-label">{t('home.totalItems')}</span>
          <span className="stat-value">{activeItems.length}</span>
          <span className="stat-sub">{locations.filter((l) => !l.deletedAt && l.kind === 'room').length} rooms</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t('home.estValue')}</span>
          <span className="stat-value">₹{Math.round(totalValue / 1000).toLocaleString('en-IN')}k</span>
          <span className="stat-sub">{t('common.userEstimate')}</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t('home.activeWarranties')}</span>
          <span className="stat-value">{activeWarrantyCount}</span>
          <span className="stat-sub">{timeline.next30.length} ≤ 30d</span>
        </div>
        <div className="stat-card">
          <span className="stat-label">{t('home.attentionNeeded')}</span>
          <span className="stat-value" style={{ color: attentionCount > 0 ? 'var(--accent)' : 'var(--ok)' }}>{attentionCount}</span>
          <span className="stat-sub">{dailyDigest.overdue.length} overdue</span>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid-4">
        <button type="button" className="quick-action" onClick={onAddItem}>
          <IconPlus size={22} />
          <span>{t('home.quickAdd')}</span>
        </button>
        <button type="button" className="quick-action" onClick={onOpenScanner}>
          <IconQr size={22} />
          <span>{t('home.quickScan')}</span>
        </button>
        <button type="button" className="quick-action" onClick={() => onOpenClaimKit(repeatFailures[0]?.item.id || activeItems[0]?.id)}>
          <IconFileText size={22} />
          <span>{t('home.quickClaim')}</span>
        </button>
        <button type="button" className="quick-action" onClick={onOpenEmergency}>
          <IconPhone size={22} />
          <span>{t('home.quickEmergency')}</span>
        </button>
      </div>

      {/* Calm factual notices: missed AMC visits & repeat repairs */}
      {(missedAmcs.length > 0 || repeatFailures.length > 0) && (
        <section className="stack-sm">
          <h2>{t('home.alertsTitle')}</h2>
          <div className="grid-2">
            {missedAmcs.map((s) => (
              <div key={s.contract.id} className="card-warn stack-sm">
                <div className="row-between">
                  <div className="row">
                    <IconAlert size={18} />
                    <strong>AMC — {s.contract.vendorName}</strong>
                  </div>
                  <span className="badge badge-warn">
                    {s.visitsDelivered}/{s.visitsPromised} visits
                  </span>
                </div>
                <p className="small secondary">{t('home.amcMissedNote')}</p>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => onGoToCare('amc')}>
                    Open AMC record
                  </button>
                </div>
              </div>
            ))}
            {repeatFailures.map(({ item, report }) => (
              <div key={item.id} className="card-alert stack-sm">
                <div className="row-between">
                  <div className="row">
                    <IconAlert size={18} />
                    <strong>{lang === 'ta' && item.nameTa ? item.nameTa : item.name}</strong>
                  </div>
                  <span className="badge badge-danger">{report.recentRepairCount} repairs</span>
                </div>
                <p className="small secondary">{report.summary}</p>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenItem(item.id)}>
                    Review history &amp; claim kit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Warranty & AMC Expiry Timeline (30 / 90 / 365 days) */}
      <section className="card stack-sm">
        <div className="row-between">
          <h2>{t('home.expiryTimeline')}</h2>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => onGoToCare('timeline')}>
            View all →
          </button>
        </div>
        <div className="grid-3">
          <div className="card-muted stack-sm">
            <div className="row-between">
              <strong className="small">{t('home.next30')}</strong>
              <span className="badge badge-danger">{timeline.next30.length}</span>
            </div>
            {timeline.next30.slice(0, 3).map((e) => (
              <button
                key={e.id}
                type="button"
                className="list-row list-row-btn"
                style={{ padding: '8px 10px' }}
                onClick={() => e.itemId && onOpenItem(e.itemId)}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="small" style={{ fontWeight: 600 }}>{e.title}</div>
                  <div className="xs muted">{e.endDate} · {e.daysRemaining}d left</div>
                </div>
              </button>
            ))}
            {timeline.next30.length === 0 && <span className="xs muted">None in next 30 days</span>}
          </div>

          <div className="card-muted stack-sm">
            <div className="row-between">
              <strong className="small">{t('home.next90')}</strong>
              <span className="badge badge-warn">{timeline.next90.length}</span>
            </div>
            {timeline.next90.slice(0, 3).map((e) => (
              <button
                key={e.id}
                type="button"
                className="list-row list-row-btn"
                style={{ padding: '8px 10px' }}
                onClick={() => e.itemId && onOpenItem(e.itemId)}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="small" style={{ fontWeight: 600 }}>{e.title}</div>
                  <div className="xs muted">{e.endDate} · {e.daysRemaining}d left</div>
                </div>
              </button>
            ))}
            {timeline.next90.length === 0 && <span className="xs muted">None in 31–90 days</span>}
          </div>

          <div className="card-muted stack-sm">
            <div className="row-between">
              <strong className="small">{t('home.next365')}</strong>
              <span className="badge badge-primary">{timeline.next365.length}</span>
            </div>
            {timeline.next365.slice(0, 3).map((e) => (
              <button
                key={e.id}
                type="button"
                className="list-row list-row-btn"
                style={{ padding: '8px 10px' }}
                onClick={() => e.itemId && onOpenItem(e.itemId)}
              >
                <div style={{ minWidth: 0 }}>
                  <div className="small" style={{ fontWeight: 600 }}>{e.title}</div>
                  <div className="xs muted">{e.endDate} · {e.daysRemaining}d left</div>
                </div>
              </button>
            ))}
            {timeline.next365.length === 0 && <span className="xs muted">None in 91–365 days</span>}
          </div>
        </div>
        <p className="xs muted">{t('common.verifyWithBrand')}</p>
      </section>

      {/* Upcoming Digest & Lent Items */}
      <div className="grid-2">
        <section className="card stack-sm">
          <div className="row-between">
            <h2>{t('home.upcomingCare')}</h2>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onGoToCare('reminders')}>
              Manage →
            </button>
          </div>
          <p className="xs muted">{weeklyDigest.summaryText}</p>
          {[...weeklyDigest.overdue, ...weeklyDigest.dueNow, ...weeklyDigest.comingUp].slice(0, 5).map(({ reminder, state }) => {
            const full = reminders.find((x) => x.id === reminder.id);
            return (
              <div key={reminder.id} className="list-row" style={{ padding: '10px 12px' }}>
                <div style={{ minWidth: 0 }}>
                  <div className="small" style={{ fontWeight: 600 }}>
                    {lang === 'ta' && full?.titleTa ? full.titleTa : reminder.title}
                  </div>
                  <div className="xs muted">
                    {state.effectiveDate || 'No date'} · {reminder.ruleSource || t('common.checkManual')}
                  </div>
                </div>
                <span className={`badge ${state.status === 'overdue' ? 'badge-danger' : state.status === 'due' ? 'badge-warn' : 'badge-info'}`}>
                  {state.status}
                </span>
              </div>
            );
          })}
        </section>

        <section className="card stack-sm">
          <div className="row-between">
            <h2>{t('home.lendingReminders')}</h2>
            <IconBox size={18} />
          </div>
          {lentItems.length === 0 ? (
            <p className="small muted">No items currently lent out.</p>
          ) : (
            lentItems.map((it) => {
              const phone = (it.lending?.borrowerPhone || '').replace(/[^\d]/g, '');
              const msg = encodeURIComponent(`Hi ${it.lending?.borrowerName}, gentle reminder about the ${it.name} lent on ${it.lending?.lentDate}. Whenever convenient, please let me know when I can collect it. Thank you!`);
              return (
                <div key={it.id} className="card-muted stack-sm">
                  <div className="row-between">
                    <strong>{it.name}</strong>
                    <span className="badge badge-warn">Lent out</span>
                  </div>
                  <p className="xs secondary">
                    To {it.lending?.borrowerName} on {it.lending?.lentDate}
                    {it.lending?.expectedReturnDate ? ` · Expected: ${it.lending.expectedReturnDate}` : ''}
                  </p>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => onOpenItem(it.id)}>
                      Open item
                    </button>
                    {phone && (
                      <a
                        className="btn btn-sm btn-primary"
                        href={`https://wa.me/91${phone.slice(-10)}?text=${msg}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        WhatsApp reminder
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </section>
      </div>
    </div>
  );
};
