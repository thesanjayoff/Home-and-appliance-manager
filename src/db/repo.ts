import { APP_CONFIG, STORAGE_KEYS } from '../config';
import type {
  AuditLogEntry,
  DocumentAttachment,
  EmergencyCardData,
  Item,
  VeeduExportBundle,
} from '../types';
import {
  decryptText,
  encryptBackupPayload,
  encryptText,
  randomId,
  type EncryptedBackupEnvelope,
} from './crypto';
import { db, DEFAULT_EMERGENCY_CARD } from './db';

export type SoftDeleteTable =
  | 'locations'
  | 'items'
  | 'documents'
  | 'warranties'
  | 'amcs'
  | 'serviceLogs'
  | 'reminders'
  | 'renewals'
  | 'gasLogs'
  | 'handovers'
  | 'movingBoxes';

export function getActiveActorId(): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.activeMember) || 'member_owner';
  } catch {
    return 'member_owner';
  }
}

export async function logAudit(
  action: AuditLogEntry['action'],
  entityType: string,
  entityId: string,
  summary: string,
): Promise<void> {
  const entry: AuditLogEntry = {
    id: randomId('aud'),
    timestamp: new Date().toISOString(),
    actorMemberId: getActiveActorId(),
    action,
    entityType,
    entityId,
    summary,
  };
  await db.auditLogs.put(entry);
}

/** Encrypts sensitive personal fields of an item before persisting to IndexedDB. */
export async function saveItemEncrypted(item: Item, isNew = false): Promise<Item> {
  const now = new Date().toISOString();
  const stored: Item = {
    ...item,
    serialNumber: await encryptText(item.serialNumber),
    gstNumber: item.gstNumber ? await encryptText(item.gstNumber) : undefined,
    notes: item.notes ? await encryptText(item.notes) : undefined,
    createdAt: item.createdAt || now,
    updatedAt: now,
  };
  await db.items.put(stored);
  await logAudit(isNew ? 'create' : 'update', 'item', item.id, `${isNew ? 'Added' : 'Updated'} item: ${item.name}`);
  return stored;
}

export async function decryptItem(item: Item): Promise<Item> {
  return {
    ...item,
    serialNumber: await decryptText(item.serialNumber),
    gstNumber: item.gstNumber ? await decryptText(item.gstNumber) : undefined,
    notes: item.notes ? await decryptText(item.notes) : undefined,
  };
}

export async function decryptDocumentMeta(doc: DocumentAttachment): Promise<DocumentAttachment> {
  return {
    ...doc,
    ocrText: doc.ocrText ? await decryptText(doc.ocrText) : undefined,
  };
}

export async function softDelete(table: SoftDeleteTable, id: string, label: string): Promise<void> {
  const now = new Date().toISOString();
  await db[table].update(id as never, { deletedAt: now, updatedAt: now } as never);
  await logAudit('delete', table, id, `Soft-deleted ${table}: ${label}`);
}

export async function restoreRecord(table: SoftDeleteTable, id: string, label: string): Promise<void> {
  const now = new Date().toISOString();
  await db[table].update(id as never, { deletedAt: undefined, updatedAt: now } as never);
  await logAudit('restore', table, id, `Restored ${table}: ${label}`);
}

export async function permanentlyDelete(table: SoftDeleteTable, id: string, label: string): Promise<void> {
  await db[table].delete(id);
  await logAudit('delete', table, id, `Permanently deleted ${table}: ${label}`);
}

export async function exportFullBundle(): Promise<VeeduExportBundle> {
  const emergencyRow = await db.settings.get('emergencyCard');
  const [
    locations,
    items,
    documents,
    warranties,
    amcs,
    serviceLogs,
    reminders,
    renewals,
    gasLogs,
    checklists,
    brands,
    members,
    auditLogs,
    handovers,
    movingBoxes,
    sharedLinks,
  ] = await Promise.all([
    db.locations.toArray(),
    db.items.toArray(),
    db.documents.toArray(),
    db.warranties.toArray(),
    db.amcs.toArray(),
    db.serviceLogs.toArray(),
    db.reminders.toArray(),
    db.renewals.toArray(),
    db.gasLogs.toArray(),
    db.checklists.toArray(),
    db.brands.toArray(),
    db.members.toArray(),
    db.auditLogs.toArray(),
    db.handovers.toArray(),
    db.movingBoxes.toArray(),
    db.sharedLinks.toArray(),
  ]);

  const decryptedItems = await Promise.all(items.map(decryptItem));
  const cleanDocs = await Promise.all(
    documents.map(async (d) => {
      const { encryptedData: _bin, ...rest } = await decryptDocumentMeta(d);
      return rest;
    }),
  );

  return {
    format: 'veedu-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    locations,
    items: decryptedItems,
    documents: cleanDocs,
    warranties,
    amcs,
    serviceLogs,
    reminders,
    renewals,
    gasLogs,
    checklists,
    brands,
    members,
    auditLogs,
    handovers,
    movingBoxes,
    sharedLinks,
    emergencyCard: (emergencyRow?.value as EmergencyCardData) || DEFAULT_EMERGENCY_CARD,
  };
}

export async function restoreFullBundle(bundle: VeeduExportBundle, mode: 'replace' | 'merge' = 'replace'): Promise<number> {
  if (bundle?.format !== 'veedu-backup') {
    throw new Error(`Invalid ${APP_CONFIG.name} backup bundle.`);
  }
  const encryptedItems = bundle.items?.length
    ? await Promise.all(
        bundle.items.map(async (it) => ({
          ...it,
          serialNumber: await encryptText(it.serialNumber),
          gstNumber: it.gstNumber ? await encryptText(it.gstNumber) : undefined,
          notes: it.notes ? await encryptText(it.notes) : undefined,
        })),
      )
    : [];

  await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') {
      await Promise.all([
        db.locations.clear(),
        db.items.clear(),
        db.documents.clear(),
        db.warranties.clear(),
        db.amcs.clear(),
        db.serviceLogs.clear(),
        db.reminders.clear(),
        db.renewals.clear(),
        db.gasLogs.clear(),
        db.checklists.clear(),
        db.brands.clear(),
        db.members.clear(),
        db.auditLogs.clear(),
        db.handovers.clear(),
        db.movingBoxes.clear(),
        db.sharedLinks.clear(),
      ]);
    }
    if (bundle.locations?.length) await db.locations.bulkPut(bundle.locations);
    if (encryptedItems.length) await db.items.bulkPut(encryptedItems);
    if (bundle.documents?.length) await db.documents.bulkPut(bundle.documents as DocumentAttachment[]);
    if (bundle.warranties?.length) await db.warranties.bulkPut(bundle.warranties);
    if (bundle.amcs?.length) await db.amcs.bulkPut(bundle.amcs);
    if (bundle.serviceLogs?.length) await db.serviceLogs.bulkPut(bundle.serviceLogs);
    if (bundle.reminders?.length) await db.reminders.bulkPut(bundle.reminders);
    if (bundle.renewals?.length) await db.renewals.bulkPut(bundle.renewals);
    if (bundle.gasLogs?.length) await db.gasLogs.bulkPut(bundle.gasLogs);
    if (bundle.checklists?.length) await db.checklists.bulkPut(bundle.checklists);
    if (bundle.brands?.length) await db.brands.bulkPut(bundle.brands);
    if (bundle.members?.length) await db.members.bulkPut(bundle.members);
    if (bundle.auditLogs?.length) await db.auditLogs.bulkPut(bundle.auditLogs);
    if (bundle.handovers?.length) await db.handovers.bulkPut(bundle.handovers);
    if (bundle.movingBoxes?.length) await db.movingBoxes.bulkPut(bundle.movingBoxes);
    if (bundle.sharedLinks?.length) await db.sharedLinks.bulkPut(bundle.sharedLinks);
    if (bundle.emergencyCard) {
      await db.settings.put({ key: 'emergencyCard', value: bundle.emergencyCard });
    }
  });
  await logAudit('restore', 'backup', 'bundle', `Restored backup (${bundle.items?.length || 0} items, mode=${mode})`);
  return bundle.items?.length || 0;
}

export async function createLocalAutoBackup(note = 'Automatic local snapshot'): Promise<void> {
  const bundle = await exportFullBundle();
  const payloadJson = JSON.stringify(bundle);
  const id = randomId('bak');
  await db.backups.put({
    meta: {
      id,
      createdAt: new Date().toISOString(),
      itemCount: bundle.items.filter((i) => !i.deletedAt).length,
      encrypted: false,
      sizeBytes: payloadJson.length,
      note,
    },
    payloadJson,
  });
  // Keep latest 5 snapshots so storage stays lean.
  const all = await db.backups.orderBy('meta.createdAt').toArray();
  if (all.length > 5) {
    const stale = all.slice(0, all.length - 5);
    await db.backups.bulkDelete(stale.map((b) => b.meta.id));
  }
  try {
    localStorage.setItem(STORAGE_KEYS.lastBackupAt, new Date().toISOString());
  } catch {
    // ignore
  }
}

export async function createEncryptedBackupFile(passphrase: string): Promise<EncryptedBackupEnvelope> {
  const bundle = await exportFullBundle();
  await logAudit('export', 'backup', 'encrypted', `Exported encrypted backup (${bundle.items.length} items)`);
  return encryptBackupPayload(bundle, passphrase);
}

export async function wipeAllData(): Promise<void> {
  await Promise.all(db.tables.map((t) => t.clear()));
  try {
    Object.values(STORAGE_KEYS).forEach((k) => {
      if (k !== STORAGE_KEYS.language && k !== STORAGE_KEYS.theme) {
        localStorage.removeItem(k);
      }
    });
  } catch {
    // ignore
  }
}
