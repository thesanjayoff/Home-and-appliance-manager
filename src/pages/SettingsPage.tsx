import React, { useState } from 'react';
import { db, DEFAULT_EMERGENCY_CARD } from '../db/db';
import {
  decryptBackupPayload,
  disableAppLock,
  disableValuablesLock,
  enableAppLock,
  enableValuablesLock,
  hasAppLock,
  hasValuablesLock,
  randomId,
  type EncryptedBackupEnvelope,
} from '../db/crypto';
import {
  createEncryptedBackupFile,
  createLocalAutoBackup,
  exportFullBundle,
  restoreFullBundle,
  restoreRecord,
  permanentlyDelete,
  wipeAllData,
} from '../db/repo';
import { seedDemoHousehold } from '../db/demo';
import { useI18n } from '../i18n';
import type {
  AuditLogEntry,
  BackupSnapshotMeta,
  EmergencyCardData,
  FamilyMember,
  Item,
  ItemCategory,
  MemberRole,
  SharedLinkRecord,
  VeeduExportBundle,
} from '../types';
import { IconDownload, IconLock, IconShield, IconTrash, IconUsers } from '../components/Icons';

interface SettingsPageProps {
  items: Item[];
  members: FamilyMember[];
  auditLogs: AuditLogEntry[];
  sharedLinks: SharedLinkRecord[];
  backups: BackupSnapshotMeta[];
  emergencyCard: EmergencyCardData;
  theme: 'light' | 'dark';
  onSetTheme: (theme: 'light' | 'dark') => void;
  guestMode: boolean;
  onToggleGuestMode: (next: boolean) => void;
  activeMemberId: string;
  onSelectActiveMember: (id: string) => void;
  onRefreshLocks: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  items,
  members,
  auditLogs,
  sharedLinks,
  backups,
  emergencyCard,
  theme,
  onSetTheme,
  guestMode,
  onToggleGuestMode,
  activeMemberId,
  onSelectActiveMember,
  onRefreshLocks,
}) => {
  const { t, lang, setLang } = useI18n();
  const [status, setStatus] = useState('');
  const [appPin, setAppPin] = useState('');
  const [valPin, setValPin] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberRole, setNewMemberRole] = useState<MemberRole>('viewer');
  const [hideValuables, setHideValuables] = useState(true);
  const [emShutoffs, setEmShutoffs] = useState(emergencyCard.utilityShutoffs || DEFAULT_EMERGENCY_CARD.utilityShutoffs);
  const [emContacts, setEmContacts] = useState(emergencyCard.emergencyContacts || DEFAULT_EMERGENCY_CARD.emergencyContacts);
  const [emPolicy, setEmPolicy] = useState(emergencyCard.insurancePolicyNumbers || '');
  const [emShowIns, setEmShowIns] = useState(!!emergencyCard.includeInsuranceOnCard);

  const deletedItems = items.filter((i) => !!i.deletedAt);

  const handleToggleAppLock = async () => {
    try {
      if (hasAppLock()) {
        const ok = await disableAppLock(appPin);
        setStatus(ok ? 'App lock disabled.' : 'Incorrect PIN.');
      } else {
        await enableAppLock(appPin);
        setStatus('App lock enabled (AES-256 master key wrapped with PBKDF2-SHA256).');
      }
      setAppPin('');
      onRefreshLocks();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Lock error.');
    }
  };

  const handleToggleValLock = async () => {
    try {
      if (hasValuablesLock()) {
        const ok = await disableValuablesLock(valPin);
        setStatus(ok ? 'Valuables lock disabled.' : 'Incorrect PIN.');
      } else {
        await enableValuablesLock(valPin);
        setStatus('Separate Jewellery & Valuables PIN enabled.');
      }
      setValPin('');
      onRefreshLocks();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Lock error.');
    }
  };

  const handleExportEncrypted = async () => {
    try {
      if (backupPass.length < 6) {
        setStatus('Enter a backup passphrase (at least 6 characters).');
        return;
      }
      const env = await createEncryptedBackupFile(backupPass);
      const blob = new Blob([JSON.stringify(env, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `veedu-encrypted-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Encrypted backup exported with SHA-256 checksum.');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const handleExportPlain = async () => {
    const bundle = await exportFullBundle();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veedu-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus('Full JSON export downloaded.');
  };

  const handleRestoreFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as EncryptedBackupEnvelope | VeeduExportBundle;
      if (parsed.format === 'veedu-encrypted-backup') {
        if (!backupPass) {
          setStatus('Enter the backup passphrase first to decrypt this file.');
          return;
        }
        const decrypted = await decryptBackupPayload<VeeduExportBundle>(parsed, backupPass);
        const count = await restoreFullBundle(decrypted, 'replace');
        setStatus(`Restored ${count} items from encrypted backup.`);
      } else {
        const count = await restoreFullBundle(parsed, 'replace');
        setStatus(`Restored ${count} items from backup.`);
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Restore failed.');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemberName.trim()) return;
    const now = new Date().toISOString();
    const hiddenCategories: ItemCategory[] = hideValuables ? ['jewellery_valuables'] : [];
    await db.members.put({
      id: randomId('mem'),
      name: newMemberName.trim(),
      role: newMemberRole,
      hiddenCategories,
      inviteCode: `VEEDU-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
      createdAt: now,
      updatedAt: now,
    });
    setNewMemberName('');
  };

  const handleSaveEmergency = async () => {
    await db.settings.put({
      key: 'emergencyCard',
      value: {
        utilityShutoffs: emShutoffs,
        emergencyContacts: emContacts,
        insurancePolicyNumbers: emPolicy,
        includeInsuranceOnCard: emShowIns,
        updatedAt: new Date().toISOString(),
      } satisfies EmergencyCardData,
    });
    setStatus('Emergency card saved offline.');
  };

  return (
    <div className="stack">
      <h1>{t('settings.title')}</h1>
      {status && <div className="card-tint small">{status}</div>}

      {/* Language & Theme */}
      <section className="card grid-2">
        <div className="field">
          <label>{t('settings.language')}</label>
          <div className="row">
            <button type="button" className={`btn btn-sm ${lang === 'en' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLang('en')}>English</button>
            <button type="button" className={`btn btn-sm ${lang === 'ta' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setLang('ta')}>தமிழ்</button>
          </div>
        </div>
        <div className="field">
          <label>{t('settings.theme')}</label>
          <div className="row">
            <button type="button" className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onSetTheme('light')}>Light</button>
            <button type="button" className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => onSetTheme('dark')}>Dark</button>
          </div>
        </div>
      </section>

      {/* Emergency Card (Offline) */}
      <section className="card stack-sm" id="emergency-card">
        <h2>{t('settings.emergency')}</h2>
        <div className="field">
          <label htmlFor="em-shut">Utility shut-offs (MCB, water valve, gas regulator)</label>
          <textarea id="em-shut" className="textarea" value={emShutoffs} onChange={(e) => setEmShutoffs(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="em-con">Emergency contacts</label>
          <textarea id="em-con" className="textarea" value={emContacts} onChange={(e) => setEmContacts(e.target.value)} />
        </div>
        <label className="checkbox-row small">
          <input type="checkbox" checked={emShowIns} onChange={(e) => setEmShowIns(e.target.checked)} />
          Include insurance policy numbers on emergency card
        </label>
        {emShowIns && (
          <input className="input" value={emPolicy} onChange={(e) => setEmPolicy(e.target.value)} placeholder="Policy numbers" />
        )}
        <button type="button" className="btn btn-sm btn-primary" style={{ alignSelf: 'flex-start' }} onClick={handleSaveEmergency}>
          Save offline card
        </button>
      </section>

      {/* Locks & Encryption */}
      <section className="card stack-sm">
        <div className="row"><IconLock size={20} /><h2>{t('settings.security')}</h2></div>
        <div className="grid-2">
          <div className="card-muted stack-sm">
            <strong>App lock ({hasAppLock() ? 'Active' : 'Off'})</strong>
            <input className="input" type="password" inputMode="numeric" value={appPin} onChange={(e) => setAppPin(e.target.value)} placeholder="Enter 4+ digit PIN" />
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleToggleAppLock}>
              {hasAppLock() ? 'Disable app lock' : 'Enable app lock'}
            </button>
          </div>
          <div className="card-muted stack-sm">
            <strong>Valuables category lock ({hasValuablesLock() ? 'Active' : 'Off'})</strong>
            <input className="input" type="password" inputMode="numeric" value={valPin} onChange={(e) => setValPin(e.target.value)} placeholder="Separate PIN" />
            <button type="button" className="btn btn-sm btn-secondary" onClick={handleToggleValLock}>
              {hasValuablesLock() ? 'Disable valuables lock' : 'Enable valuables lock'}
            </button>
          </div>
        </div>
      </section>

      {/* Family & Guest Mode */}
      <section className="card stack-sm">
        <div className="row-between">
          <div className="row"><IconUsers size={20} /><h2>{t('settings.family')}</h2></div>
          <label className="checkbox-row small">
            <input type="checkbox" checked={guestMode} onChange={(e) => onToggleGuestMode(e.target.checked)} />
            {t('settings.guestMode')}
          </label>
        </div>
        <div className="stack-sm">
          {members.map((m) => (
            <div key={m.id} className="list-row">
              <div>
                <strong>{m.name}</strong>
                <div className="xs muted">
                  Role: {m.role} · Hidden: {m.hiddenCategories.length ? m.hiddenCategories.join(', ') : 'None'}
                  {m.inviteCode ? ` · Invite: ${m.inviteCode}` : ''}
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${activeMemberId === m.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onSelectActiveMember(m.id)}
              >
                {activeMemberId === m.id ? 'Active view' : 'Preview view'}
              </button>
            </div>
          ))}
        </div>
        <form className="grid-3" onSubmit={handleAddMember}>
          <input className="input" value={newMemberName} onChange={(e) => setNewMemberName(e.target.value)} placeholder="Member name" required />
          <select className="select" value={newMemberRole} onChange={(e) => setNewMemberRole(e.target.value as MemberRole)}>
            <option value="editor">Editor</option>
            <option value="viewer">Viewer</option>
            <option value="owner">Owner</option>
          </select>
          <button type="submit" className="btn btn-sm btn-primary">Invite / add</button>
        </form>
        <label className="checkbox-row small">
          <input type="checkbox" checked={hideValuables} onChange={(e) => setHideValuables(e.target.checked)} />
          Hide Jewellery &amp; Valuables from new member
        </label>
      </section>

      {/* Shared Links Revocation */}
      {sharedLinks.length > 0 && (
        <section className="card stack-sm">
          <h3>Active &amp; past shared links</h3>
          {sharedLinks.map((lnk) => (
            <div key={lnk.id} className="list-row">
              <div className="xs">
                <strong>{lnk.label}</strong> ({lnk.kind}) — Expires {lnk.expiresAt.slice(0, 10)}
                {lnk.revokedAt ? ' · REVOKED' : ''}
              </div>
              {!lnk.revokedAt && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => db.sharedLinks.update(lnk.id, { revokedAt: new Date().toISOString() })}
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Backups & Restore */}
      <section className="card stack-sm">
        <h2>{t('settings.backups')}</h2>
        <div className="field">
          <label htmlFor="bak-pass">Passphrase for encrypted backup / restore</label>
          <input id="bak-pass" className="input" type="password" value={backupPass} onChange={(e) => setBackupPass(e.target.value)} placeholder="6+ characters" />
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-primary" onClick={handleExportEncrypted}>
            <IconDownload size={15} /> Encrypted backup
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={handleExportPlain}>
            One-tap JSON export
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={async () => { await createLocalAutoBackup('Manual snapshot'); setStatus('Local backup snapshot saved.'); }}>
            Save local snapshot ({backups.length})
          </button>
          <label className="btn btn-sm btn-secondary" style={{ cursor: 'pointer' }}>
            Restore backup file
            <input type="file" accept=".json" className="sr-only" onChange={(e) => e.target.files?.[0] && handleRestoreFile(e.target.files[0])} />
          </label>
        </div>
      </section>

      {/* Soft-Deleted Recycle Bin */}
      <section className="card stack-sm">
        <h2>{t('settings.trash')} ({deletedItems.length})</h2>
        {deletedItems.map((it) => (
          <div key={it.id} className="list-row">
            <span className="small">{it.name}</span>
            <div className="row">
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => restoreRecord('items', it.id, it.name)}>
                {t('common.restore')}
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => permanentlyDelete('items', it.id, it.name)}>
                <IconTrash size={15} />
              </button>
            </div>
          </div>
        ))}
        {deletedItems.length === 0 && <span className="xs muted">Recycle bin is empty.</span>}
      </section>

      {/* Privacy Notice (DPDP Act) */}
      <section className="card stack-sm">
        <div className="row"><IconShield size={20} /><h2>{t('settings.privacy')}</h2></div>
        <p className="small secondary">{t('settings.dpdpSummary')}</p>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm btn-secondary" onClick={async () => { await seedDemoHousehold(true); setStatus('Reloaded 80-item fictional demo household.'); }}>
            {t('settings.demoReset')}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={async () => {
              if (window.confirm('Permanently delete ALL household data from this device?')) {
                await wipeAllData();
                setStatus('All local data permanently deleted.');
              }
            }}
          >
            {t('settings.wipeAll')}
          </button>
        </div>
      </section>

      {/* Audit Log */}
      <section className="card stack-sm">
        <h3>{t('settings.audit')} (recent {Math.min(auditLogs.length, 15)})</h3>
        {auditLogs.slice(-15).reverse().map((entry) => (
          <div key={entry.id} className="xs secondary">
            <span className="mono muted">{entry.timestamp.slice(0, 16).replace('T', ' ')}</span> · <strong>{entry.action}</strong> — {entry.summary}
          </div>
        ))}
      </section>
    </div>
  );
};
