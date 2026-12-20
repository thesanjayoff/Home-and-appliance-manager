import Dexie, { type Table } from 'dexie';
import { APP_CONFIG } from '../config';
import type {
  AdminRenewal,
  AmcContract,
  AppReminderRecord,
  AuditLogEntry,
  BackupSnapshotMeta,
  BrandContact,
  ChecklistItem,
  DocumentAttachment,
  EmergencyCardData,
  FamilyMember,
  GasCylinderLog,
  Item,
  LocationNode,
  MovingBox,
  RentalHandover,
  ServiceLog,
  SharedLinkRecord,
  Warranty,
} from '../types';

export interface StoredBackupRecord {
  meta: BackupSnapshotMeta;
  payloadJson: string;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export class VeeduDatabase extends Dexie {
  locations!: Table<LocationNode, string>;
  items!: Table<Item, string>;
  documents!: Table<DocumentAttachment, string>;
  warranties!: Table<Warranty, string>;
  amcs!: Table<AmcContract, string>;
  serviceLogs!: Table<ServiceLog, string>;
  reminders!: Table<AppReminderRecord, string>;
  renewals!: Table<AdminRenewal, string>;
  gasLogs!: Table<GasCylinderLog, string>;
  checklists!: Table<ChecklistItem, string>;
  brands!: Table<BrandContact, string>;
  members!: Table<FamilyMember, string>;
  auditLogs!: Table<AuditLogEntry, string>;
  handovers!: Table<RentalHandover, string>;
  movingBoxes!: Table<MovingBox, string>;
  sharedLinks!: Table<SharedLinkRecord, string>;
  backups!: Table<StoredBackupRecord, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super(`${APP_CONFIG.slug}_db_v1`);
    this.version(1).stores({
      locations: 'id, parentId, kind, qrCode, deletedAt',
      items: 'id, locationId, category, brand, status, qrCode, ownerMemberId, updatedAt, deletedAt, *tags',
      documents: 'id, itemId, locationId, serviceLogId, amcId, renewalId, kind, deletedAt',
      warranties: 'id, itemId, type, provider, deletedAt',
      amcs: 'id, vendorName, endDate, deletedAt',
      serviceLogs: 'id, itemId, amcId, complaintDate, outcome, deletedAt',
      reminders: 'id, entityType, entityId, kind, dueDate, enabled, assignedMemberId, deletedAt',
      renewals: 'id, category, dueDate, propertyId, deletedAt',
      gasLogs: 'id, deliveryDate, deletedAt',
      checklists: 'id, category, done, assignedMemberId',
      brands: 'id, brand, category',
      members: 'id, role, isGuest',
      auditLogs: 'id, timestamp, entityType, entityId, actorMemberId',
      handovers: 'id, propertyId, kind, date, deletedAt',
      movingBoxes: 'id, qrCode, unpacked, deletedAt',
      sharedLinks: 'id, token, kind, entityId, expiresAt, revokedAt',
      backups: 'meta.id, meta.createdAt',
      settings: 'key',
    });
  }
}

export const db = new VeeduDatabase();

export const DEFAULT_EMERGENCY_CARD: EmergencyCardData = {
  utilityShutoffs: 'Main MCB: Hallway cupboard near door. Water valve: Utility balcony wall. LPG regulator: Behind kitchen stove.',
  emergencyContacts: 'Fire: 101 · Ambulance: 108 · Police: 100 · Electricity (TNPDCL): 94987 94987 · Gas leak helpline: 1906',
  insurancePolicyNumbers: '',
  includeInsuranceOnCard: false,
  updatedAt: new Date().toISOString(),
};
