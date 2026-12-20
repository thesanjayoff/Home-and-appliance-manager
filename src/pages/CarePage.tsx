import React, { useState } from 'react';
import {
  computeReminderState,
  dateOnly,
  rescheduleAfterCompletion,
  skipReminder,
  snoozeReminder,
} from '@veedu/reminder-engine';
import { db } from '../db/db';
import { randomId } from '../db/crypto';
import { logAudit } from '../db/repo';
import { useI18n } from '../i18n';
import { estimateNextGasRefill } from '../lib/decisions';
import {
  exportRemindersAsIcs,
  getHouseholdDigest,
  getScheduledPlanPreview,
  loadQuietHours,
  OEM_BATTERY_GUIDANCE,
  requestLocalNotificationPermission,
  saveQuietHours,
  showLocalNotification,
  toEngineReminder,
} from '../lib/notifications';
import { detectRepeatFailure, evaluateAmcContract } from '../lib/service';
import { CHORE_TEMPLATES } from '../lib/templates';
import { buildExpiryTimeline } from '../lib/warranty';
import type {
  AdminRenewal,
  AmcContract,
  AppReminderRecord,
  ChecklistItem,
  FamilyMember,
  GasCylinderLog,
  Item,
  ServiceLog,
  Warranty,
} from '../types';
import { IconAlert, IconBell, IconCheck, IconDownload, IconPlus } from '../components/Icons';

type CareSubTab = 'timeline' | 'amc' | 'service' | 'reminders' | 'chores' | 'renewals' | 'checklists';

interface CarePageProps {
  initialTab?: string;
  items: Item[];
  warranties: Warranty[];
  amcs: AmcContract[];
  serviceLogs: ServiceLog[];
  reminders: AppReminderRecord[];
  renewals: AdminRenewal[];
  gasLogs: GasCylinderLog[];
  checklists: ChecklistItem[];
  members: FamilyMember[];
  onOpenItem: (itemId: string) => void;
}

export const CarePage: React.FC<CarePageProps> = ({
  initialTab,
  items,
  warranties,
  amcs,
  serviceLogs,
  reminders,
  renewals,
  gasLogs,
  checklists,
  members,
  onOpenItem,
}) => {
  const { t, lang } = useI18n();
  const today = dateOnly(new Date());
  const [subTab, setSubTab] = useState<CareSubTab>(
    (['timeline', 'amc', 'service', 'reminders', 'chores', 'renewals', 'checklists'].includes(initialTab || '')
      ? (initialTab as CareSubTab)
      : 'timeline'),
  );
  const [notifMsg, setNotifMsg] = useState('');
  const [quiet, setQuiet] = useState(loadQuietHours);
  const [skipNoteById, setSkipNoteById] = useState<Record<string, string>>({});
  const [gasProvider, setGasProvider] = useState('Indane');
  const [gasCost, setGasCost] = useState('915');
  const [gasDate, setGasDate] = useState(today);
  const [newRenTitle, setNewRenTitle] = useState('');
  const [newRenDue, setNewRenDue] = useState(today);
  const [newRenAmt, setNewRenAmt] = useState('');
  const [newChkText, setNewChkText] = useState('');
  const [newChkCat, setNewChkCat] = useState<ChecklistItem['category']>('away');

  const activeItems = items.filter((i) => !i.deletedAt);
  const itemMap = new Map(activeItems.map((i) => [i.id, i]));
  const timeline = buildExpiryTimeline(activeItems, warranties, amcs, today);
  const weekly = getHouseholdDigest(reminders, 'weekly', today);
  const daily = getHouseholdDigest(reminders, 'daily', today);
  const gasForecast = estimateNextGasRefill(gasLogs, today);

  const handleMarkDone = async (r: AppReminderRecord) => {
    const patch = rescheduleAfterCompletion(toEngineReminder(r), {
      completedDate: today,
      completedUsage: r.currentUsage,
    });
    const { kind: _k, ...safePatch } = patch;
    await db.reminders.update(r.id, {
      ...safePatch,
      completionHistory: [...r.completionHistory, { date: today, usage: r.currentUsage }],
      updatedAt: new Date().toISOString(),
    });
    await logAudit('update', 'reminder', r.id, `Completed reminder: ${r.title}`);
  };

  const handleSnooze = async (r: AppReminderRecord, days: number) => {
    const patch = snoozeReminder(toEngineReminder(r), days, today);
    if (!patch) {
      setNotifMsg('Snooze limit reached for this important reminder.');
      return;
    }
    const { kind: _k, ...safePatch } = patch;
    await db.reminders.update(r.id, safePatch);
  };

  const handleSkip = async (r: AppReminderRecord) => {
    const reason = skipNoteById[r.id]?.trim() || 'Skipped by user';
    const patch = skipReminder(toEngineReminder(r), reason, today);
    const { kind: _k, ...safePatch } = patch;
    await db.reminders.update(r.id, {
      ...safePatch,
      completionHistory: [...r.completionHistory, { date: today, skipped: true, skipReason: reason }],
    });
    setSkipNoteById((p) => ({ ...p, [r.id]: '' }));
  };

  const handleAddChoreFromTemplate = async (tpl: (typeof CHORE_TEMPLATES)[number]) => {
    const id = randomId('rem');
    const now = new Date().toISOString();
    await db.reminders.put({
      id,
      entityType: 'chore',
      entityId: activeItems[0]?.id || 'home',
      title: tpl.title,
      titleTa: tpl.titleTa,
      kind: tpl.kind,
      mode: 'date',
      dueDate: undefined, // Never invent intervals as facts!
      recurring: true,
      leadDays: [7, 1],
      important: tpl.kind === 'safety',
      enabled: true,
      snoozeCount: 0,
      assignedMemberId: members[0]?.id,
      ruleSource: tpl.defaultRuleSource,
      completionHistory: [],
      createdAt: now,
      updatedAt: now,
    });
    setNotifMsg(`Added "${tpl.title}". Set your interval from the manual in Reminders.`);
    setSubTab('reminders');
  };

  const handleExportIcs = () => {
    const labels: Record<string, string> = {};
    for (const it of activeItems) labels[it.id] = it.name;
    const ics = exportRemindersAsIcs(reminders, labels, today);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veedu-reminders.ics';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotifMsg('Exported RFC 5545 .ics calendar feed (includes updates & cancellations).');
  };

  const handleEnableNotifs = async () => {
    const perm = await requestLocalNotificationPermission();
    if (perm === 'granted') {
      await showLocalNotification('Veedu Reminders', daily.summaryText);
      setNotifMsg('Notifications enabled — test notification sent.');
    } else {
      setNotifMsg(`Notification permission: ${perm}. Use .ics export as reliable offline fallback.`);
    }
  };

  const handleLogAmcVisit = async (amc: AmcContract) => {
    await db.amcs.update(amc.id, {
      visits: [...amc.visits, { id: randomId('v'), date: today, completed: true, notes: 'Logged visit' }],
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddGasLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const now = new Date().toISOString();
    await db.gasLogs.put({
      id: randomId('gas'),
      deliveryDate: gasDate,
      provider: gasProvider.trim() || 'LPG',
      cost: Number(gasCost) || 0,
      createdAt: now,
      updatedAt: now,
    });
  };

  const handleAddRenewal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRenTitle.trim()) return;
    const now = new Date().toISOString();
    await db.renewals.put({
      id: randomId('ren'),
      title: newRenTitle.trim(),
      category: 'other',
      dueDate: newRenDue,
      amountEstimate: newRenAmt ? Number(newRenAmt) : undefined,
      createdAt: now,
      updatedAt: now,
    });
    setNewRenTitle('');
    setNewRenAmt('');
  };

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChkText.trim()) return;
    await db.checklists.put({
      id: randomId('chk'),
      label: newChkText.trim(),
      category: newChkCat,
      done: false,
      updatedAt: new Date().toISOString(),
    });
    setNewChkText('');
  };

  const tabs: Array<[CareSubTab, string]> = [
    ['timeline', t('care.tabTimeline')],
    ['amc', t('care.tabAmc')],
    ['service', t('care.tabService')],
    ['reminders', t('care.tabReminders')],
    ['chores', t('care.tabChores')],
    ['renewals', t('care.tabRenewals')],
    ['checklists', t('care.tabChecklists')],
  ];

  return (
    <div className="stack">
      <div className="row-between">
        <h1>{t('care.title')}</h1>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-secondary" onClick={handleExportIcs}>
            <IconDownload size={16} /> {t('care.exportIcal')}
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={handleEnableNotifs}>
            <IconBell size={16} /> Enable alerts
          </button>
        </div>
      </div>

      {notifMsg && <div className="card-tint small">{notifMsg}</div>}

      <div className="seg-bar" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" className="seg-btn" role="tab" aria-selected={subTab === id} onClick={() => setSubTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {subTab === 'timeline' && (
        <div className="stack">
          <div className="disclaimer-note">{t('common.verifyWithBrand')}</div>
          {[
            { title: t('home.next30'), list: timeline.next30, badge: 'badge-danger' },
            { title: t('home.next90'), list: timeline.next90, badge: 'badge-warn' },
            { title: t('home.next365'), list: timeline.next365, badge: 'badge-primary' },
          ].map((bucket) => (
            <section key={bucket.title} className="card stack-sm">
              <div className="row-between">
                <h3>{bucket.title}</h3>
                <span className={`badge ${bucket.badge}`}>{bucket.list.length}</span>
              </div>
              {bucket.list.map((e) => (
                <button key={e.id} type="button" className="list-row list-row-btn" onClick={() => e.itemId && onOpenItem(e.itemId)}>
                  <div>
                    <div className="small" style={{ fontWeight: 600 }}>{e.title}</div>
                    <div className="xs muted">{e.subtitle} · Ends {e.endDate}</div>
                  </div>
                  <span className={`badge ${bucket.badge}`}>{e.daysRemaining}d</span>
                </button>
              ))}
              {bucket.list.length === 0 && <span className="xs muted">Nothing expiring in this window.</span>}
            </section>
          ))}
          {timeline.byMonth.length > 0 && (
            <section className="card stack-sm">
              <h3>Monthly summary</h3>
              <div className="grid-4">
                {timeline.byMonth.map((m) => (
                  <div key={m.month} className="card-muted">
                    <div className="xs muted">{m.month}</div>
                    <div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{m.count} expiry</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {subTab === 'amc' && (
        <div className="stack">
          {amcs.filter((a) => !a.deletedAt).map((a) => {
            const s = evaluateAmcContract(a, today);
            return (
              <div key={a.id} className={`stack-sm ${s.hasMissedVisits ? 'card-warn' : 'card'}`}>
                <div className="row-between">
                  <div>
                    <h3>{a.vendorName}</h3>
                    <div className="xs muted">{a.startDate} → {a.endDate} · Fee ₹{a.fee.toLocaleString('en-IN')}</div>
                  </div>
                  <span className={`badge ${s.hasMissedVisits ? 'badge-danger' : 'badge-ok'}`}>
                    {s.visitsDelivered}/{s.visitsPromised} visits delivered
                  </span>
                </div>
                {s.hasMissedVisits && (
                  <div className="row small" style={{ color: 'var(--warn)', fontWeight: 600 }}>
                    <IconAlert size={16} /> {s.visitsBehind} visit(s) behind schedule to date.
                  </div>
                )}
                {a.privateNotes && <p className="xs secondary">Private note: {a.privateNotes}</p>}
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => handleLogAmcVisit(a)}>
                    <IconCheck size={16} /> Log completed visit
                  </button>
                  {a.vendorPhone && (
                    <a className="btn btn-sm btn-secondary" href={`tel:${a.vendorPhone.replace(/\s+/g, '')}`}>
                      Call {a.vendorPhone}
                    </a>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'service' && (
        <div className="stack">
          {activeItems
            .map((item) => ({ item, report: detectRepeatFailure(item.id, serviceLogs, today) }))
            .filter((x) => x.report.totalRepairCount > 0)
            .map(({ item, report }) => (
              <div key={item.id} className={`stack-sm ${report.isRepeatedFailure ? 'card-alert' : 'card'}`}>
                <div className="row-between">
                  <button type="button" className="btn btn-ghost btn-sm" style={{ paddingLeft: 0, fontWeight: 700 }} onClick={() => onOpenItem(item.id)}>
                    {lang === 'ta' && item.nameTa ? item.nameTa : item.name} →
                  </button>
                  <span className={`badge ${report.isRepeatedFailure ? 'badge-danger' : 'badge-neutral'}`}>
                    ₹{report.cumulativeRepairCost.toLocaleString('en-IN')} total
                  </span>
                </div>
                <p className="small secondary">{report.summary}</p>
              </div>
            ))}
        </div>
      )}

      {subTab === 'reminders' && (
        <div className="stack">
          <div className="card-tint stack-sm">
            <strong>{t('care.digestTitle')}</strong>
            <div className="small">Daily: {daily.summaryText}</div>
            <div className="small">Weekly: {weekly.summaryText}</div>
            <div className="xs muted">
              Upcoming queued notifications (quiet-hours aware): {getScheduledPlanPreview(reminders, today).length}
            </div>
          </div>

          {reminders.filter((r) => !r.deletedAt).map((r) => {
            const st = computeReminderState(toEngineReminder(r), { today });
            return (
              <div key={r.id} className="card stack-sm">
                <div className="row-between">
                  <div>
                    <div style={{ fontWeight: 650 }}>{lang === 'ta' && r.titleTa ? r.titleTa : r.title}</div>
                    <div className="xs muted">
                      {st.effectiveDate || 'No date set'} · {r.mode === 'both' ? `Date or ${r.usageUnit}` : r.mode}
                      {st.usageRemaining != null ? ` · ${st.usageRemaining} ${r.usageUnit} left` : ''}
                      {' · '}{r.ruleSource || t('common.checkManual')}
                    </div>
                  </div>
                  <span className={`badge ${st.status === 'overdue' ? 'badge-danger' : st.status === 'due' ? 'badge-warn' : 'badge-info'}`}>
                    {st.status}
                  </span>
                </div>
                <div className="row-wrap">
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => handleMarkDone(r)}>
                    <IconCheck size={15} /> {t('care.markDone')}
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleSnooze(r, 3)}>
                    {t('care.snooze')} 3d
                  </button>
                  <input
                    className="input"
                    style={{ maxWidth: 190, minHeight: 40 }}
                    placeholder="Skip reason"
                    value={skipNoteById[r.id] || ''}
                    onChange={(e) => setSkipNoteById((p) => ({ ...p, [r.id]: e.target.value }))}
                  />
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => handleSkip(r)}>
                    {t('care.skip')}
                  </button>
                </div>
              </div>
            );
          })}

          <div className="card stack-sm">
            <h3>Quiet hours</h3>
            <div className="row-wrap">
              <label className="checkbox-row small">
                <input
                  type="checkbox"
                  checked={quiet.enabled}
                  onChange={(e) => {
                    const next = { ...quiet, enabled: e.target.checked };
                    setQuiet(next);
                    saveQuietHours(next);
                  }}
                />
                Silence alerts {quiet.startHour}:00 → {quiet.endHour}:00
              </label>
            </div>
            <div className="divider" />
            <h3>Phone battery-restriction guide</h3>
            {OEM_BATTERY_GUIDANCE.map((g) => (
              <div key={g.brand} className="xs secondary">
                <strong>{g.brand}:</strong> {lang === 'ta' ? g.tipTa : g.tipEn}
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'chores' && (
        <div className="stack">
          <div className="disclaimer-note">{t('common.checkManual')}</div>
          <div className="grid-2">
            {CHORE_TEMPLATES.map((tpl) => (
              <div key={tpl.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{lang === 'ta' ? tpl.titleTa : tpl.title}</strong>
                  <span className="badge badge-neutral">{tpl.kind}</span>
                </div>
                <p className="xs muted">{lang === 'ta' ? tpl.promptTa : tpl.prompt}</p>
                <button type="button" className="btn btn-sm btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => handleAddChoreFromTemplate(tpl)}>
                  <IconPlus size={15} /> Add chore
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'renewals' && (
        <div className="stack">
          <div className="disclaimer-note">{t('common.verifyBill')}</div>
          <div className="grid-2">
            {renewals.filter((r) => !r.deletedAt).map((r) => (
              <div key={r.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{lang === 'ta' && r.titleTa ? r.titleTa : r.title}</strong>
                  <span className="badge badge-warn">Due {r.dueDate}</span>
                </div>
                <div className="xs muted">
                  Est. ₹{r.amountEstimate?.toLocaleString('en-IN') || '-'} · {r.notes || t('common.verifyBill')}
                </div>
                {r.officialPortalUrl && (
                  <a className="xs" href={r.officialPortalUrl} target="_blank" rel="noopener noreferrer">
                    Open official portal →
                  </a>
                )}
              </div>
            ))}
          </div>
          <form className="card stack-sm" onSubmit={handleAddRenewal}>
            <h3>Add annual / periodic bill reminder</h3>
            <div className="grid-3">
              <input className="input" value={newRenTitle} onChange={(e) => setNewRenTitle(e.target.value)} placeholder="e.g. Water & sewage tax" required />
              <input className="input" type="date" value={newRenDue} onChange={(e) => setNewRenDue(e.target.value)} />
              <input className="input" type="number" value={newRenAmt} onChange={(e) => setNewRenAmt(e.target.value)} placeholder="Est. INR" />
            </div>
            <button type="submit" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }}>Add renewal</button>
          </form>

          <section className="card stack-sm">
            <h3>{t('care.gasTracker')}</h3>
            <p className="small secondary">
              {gasForecast.note}
              {gasForecast.estimatedNextDueDate ? ` Next est. refill: ${gasForecast.estimatedNextDueDate} (${gasForecast.daysUntilEstimate}d).` : ''}
            </p>
            <form className="grid-3" onSubmit={handleAddGasLog}>
              <input className="input" value={gasProvider} onChange={(e) => setGasProvider(e.target.value)} placeholder="Provider" />
              <input className="input" type="date" value={gasDate} onChange={(e) => setGasDate(e.target.value)} />
              <div className="row">
                <input className="input" type="number" value={gasCost} onChange={(e) => setGasCost(e.target.value)} placeholder="Cost" />
                <button type="submit" className="btn btn-sm btn-primary">Log</button>
              </div>
            </form>
          </section>
        </div>
      )}

      {subTab === 'checklists' && (
        <div className="stack">
          <div className="disclaimer-note">{t('care.awayPrivacyNote')}</div>
          {(['away', 'visitor'] as const).map((cat) => (
            <section key={cat} className="card stack-sm">
              <h3>{cat === 'away' ? 'While we are away' : 'Visitor / house-sitter checklist'}</h3>
              {checklists.filter((c) => c.category === cat).map((c) => (
                <label key={c.id} className="checkbox-row small">
                  <input
                    type="checkbox"
                    checked={c.done}
                    onChange={() => db.checklists.update(c.id, { done: !c.done, updatedAt: new Date().toISOString() })}
                  />
                  <span style={{ textDecoration: c.done ? 'line-through' : 'none', opacity: c.done ? 0.65 : 1 }}>
                    {lang === 'ta' && c.labelTa ? c.labelTa : c.label}
                  </span>
                </label>
              ))}
            </section>
          ))}
          <form className="card stack-sm" onSubmit={handleAddChecklist}>
            <div className="grid-3">
              <input className="input" value={newChkText} onChange={(e) => setNewChkText(e.target.value)} placeholder="Add checklist step..." required />
              <select className="select" value={newChkCat} onChange={(e) => setNewChkCat(e.target.value as ChecklistItem['category'])}>
                <option value="away">While we are away</option>
                <option value="visitor">Visitor / house-sitter</option>
              </select>
              <button type="submit" className="btn btn-sm btn-primary">Add item</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
