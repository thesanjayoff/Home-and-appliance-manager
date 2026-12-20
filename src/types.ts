export type Language = 'en' | 'ta';

export type LocationKind = 'property' | 'room' | 'shelf' | 'container';

export type PropertyKind = 'home' | 'parents_home' | 'rental' | 'shop' | 'other';

export interface LocationNode {
  id: string;
  name: string;
  nameTa?: string;
  kind: LocationKind;
  propertyKind?: PropertyKind;
  parentId: string | null;
  photoId?: string;
  qrCode: string;
  notes?: string;
  address?: string;
  isRentalUnit?: boolean;
  tenantName?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type ItemCategory =
  | 'kitchen'
  | 'cooling_heating'
  | 'electronics'
  | 'furniture'
  | 'tools'
  | 'vehicle_accessories'
  | 'jewellery_valuables'
  | 'documents'
  | 'consumables';

export type ItemCondition = 'new' | 'good' | 'fair' | 'needs_repair' | 'broken';

export type ItemStatus =
  | 'in_use'
  | 'stored'
  | 'lent_out'
  | 'in_repair'
  | 'sold'
  | 'gifted'
  | 'recycled'
  | 'lost';

export type PaymentMode = 'upi' | 'card' | 'cash' | 'emi' | 'netbanking' | 'gift' | 'other';

export interface LendingRecord {
  borrowerName: string;
  borrowerPhone?: string;
  lentDate: string;
  expectedReturnDate?: string;
  returnedDate?: string;
  notes?: string;
}

export interface ResaleChecklistState {
  factoryReset: boolean;
  accountsRemoved: boolean;
  simMemoryRemoved: boolean;
  personalDataErased: boolean;
  locksRemoved: boolean;
  handoverNotes?: string;
  buyerName?: string;
  salePrice?: number;
  date?: string;
}

export interface DisposalRecord {
  method: 'ewaste_authorized' | 'recycled' | 'donated' | 'scrapped' | 'returned_brand' | 'lost';
  channel?: string;
  date: string;
  certificateNote?: string;
  verifiedLinkUrl?: string;
  verifiedLinkDate?: string;
}

export interface Item {
  id: string;
  name: string;
  nameTa?: string;
  category: ItemCategory;
  locationId: string;
  brand: string;
  model: string;
  serialNumber: string; // stored encrypted at rest
  purchaseDate?: string;
  installationDate?: string;
  seller?: string;
  gstNumber?: string; // stored encrypted at rest
  invoiceNumber?: string;
  price?: number;
  gstAmount?: number;
  currentEstimatedValue?: number; // clearly labelled user estimate
  paymentMode?: PaymentMode;
  quantity: number;
  condition: ItemCondition;
  status: ItemStatus;
  powerWatts?: number;
  dailyUsageHours?: number;
  expectedLifetimeYears?: number;
  ownerMemberId?: string;
  hiddenFromMemberIds?: string[];
  tags: string[];
  notes?: string; // stored encrypted at rest
  customFields: Record<string, string>;
  photoIds: string[];
  nameplatePhotoId?: string;
  qrCode: string;
  lending?: LendingRecord;
  resale?: ResaleChecklistState;
  disposal?: DisposalRecord;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type DocumentKind = 'invoice' | 'warranty_card' | 'manual' | 'service_report' | 'photo' | 'receipt' | 'other';

export interface DocumentAttachment {
  id: string;
  itemId?: string;
  locationId?: string;
  serviceLogId?: string;
  amcId?: string;
  renewalId?: string;
  kind: DocumentKind;
  title: string;
  mimeType: string;
  sizeBytes: number;
  originalSizeBytes?: number;
  compressed: boolean;
  exifStripped: boolean;
  isLowContrastThermal?: boolean;
  ocrText?: string; // searchable extracted text (encrypted at rest)
  ocrConfirmed?: boolean;
  expiryDate?: string;
  /** AES-GCM encrypted blob stored as ArrayBuffer in separate table or inline */
  encryptedData?: ArrayBuffer;
  iv?: string;
  /** Optional preview data URL (in-memory only or encrypted) */
  previewDataUrl?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type WarrantyType = 'product' | 'component' | 'extended' | 'retailer' | 'credit_card' | 'other';
export type WarrantyStartRule = 'purchase_date' | 'installation_date' | 'custom_date';

export interface Warranty {
  id: string;
  itemId: string;
  type: WarrantyType;
  componentName?: string; // e.g. Compressor, Motor, Display Panel
  provider: string;
  startRule: WarrantyStartRule;
  customStartDate?: string;
  durationMonths: number | null; // null when isLifetime is true
  isLifetime?: boolean;
  manualEndDateOverride?: string;
  overrideReason?: string;
  termsSummary?: string;
  exclusions?: string;
  claimContact?: string; // phone/email (encrypted)
  claimUrl?: string;
  documentId?: string;
  sourcePageNote?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface AmcVisitRecord {
  id: string;
  date: string;
  technician?: string;
  notes?: string;
  serviceReportDocId?: string;
  completed: boolean;
}

export interface AmcContract {
  id: string;
  vendorName: string;
  vendorPhone?: string;
  itemIds: string[];
  startDate: string;
  endDate: string;
  fee: number;
  paymentDate?: string;
  paymentMode?: PaymentMode;
  visitsPromisedPerYear: number;
  visits: AmcVisitRecord[];
  scheduledVisitDates: string[];
  leadDays: number[];
  vendorRating?: number; // 1-5 private note
  privateNotes?: string;
  documentId?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export type ComplaintChannel = 'phone' | 'app' | 'website' | 'email' | 'walk_in';

export interface ServiceLog {
  id: string;
  itemId: string;
  amcId?: string;
  complaintDate: string;
  channel: ComplaintChannel;
  ticketNumber?: string;
  serviceCentre?: string;
  technician?: string;
  visitDates: string[];
  diagnosis?: string;
  partsReplaced?: string;
  costPaid: number;
  wasCharged: boolean;
  outcome: 'resolved' | 'pending' | 'partially_resolved' | 'replaced' | 'unrepairable';
  followUpNote?: string;
  photoIds: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface AdminRenewal {
  id: string;
  title: string;
  titleTa?: string;
  category: 'property_tax' | 'insurance' | 'society_maintenance' | 'broadband' | 'electricity_deposit' | 'water_sewage' | 'domestic_help' | 'other';
  dueDate: string;
  amountEstimate?: number;
  officialPortalUrl?: string;
  accountRef?: string; // encrypted
  intervalDays?: number;
  receiptDocId?: string;
  notes?: string;
  propertyId?: string;
  lastPaidDate?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface GasCylinderLog {
  id: string;
  deliveryDate: string;
  provider: string;
  cost: number;
  emptyDate?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  labelTa?: string;
  done: boolean;
  category: 'visitor' | 'away' | 'moving' | 'custom';
  assignedMemberId?: string;
  notes?: string;
  updatedAt: string;
}

export interface BrandContact {
  id: string;
  brand: string;
  category?: ItemCategory;
  customerCarePhone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  appName?: string;
  serviceCentreAddress?: string;
  lastVerifiedDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type MemberRole = 'owner' | 'editor' | 'viewer';

export interface FamilyMember {
  id: string;
  name: string;
  role: MemberRole;
  phone?: string;
  email?: string;
  hiddenCategories: ItemCategory[];
  inviteCode?: string;
  isGuest?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorMemberId: string;
  action: 'create' | 'update' | 'delete' | 'restore' | 'export' | 'share' | 'revoke' | 'sync' | 'ai_confirm';
  entityType: string;
  entityId: string;
  summary: string;
}

export interface SharedLinkRecord {
  id: string;
  token: string;
  kind: 'handover' | 'claim_kit' | 'guest_checklist';
  entityId: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface HandoverChecklistRow {
  id: string;
  room: string;
  itemName: string;
  condition: 'good' | 'minor_wear' | 'damaged' | 'missing';
  notes?: string;
  photoDataUrl?: string;
  timestamp: string;
}

export interface RentalHandover {
  id: string;
  propertyId: string;
  kind: 'move_in' | 'move_out';
  date: string;
  landlordName: string;
  tenantName: string;
  electricityReading?: string;
  waterReading?: string;
  gasReading?: string;
  fixtures: string[];
  rows: HandoverChecklistRow[];
  landlordConfirmedAt?: string;
  tenantConfirmedAt?: string;
  sha256Hash?: string;
  shareToken?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface MovingBox {
  id: string;
  label: string;
  qrCode: string;
  sourceRoom: string;
  destinationRoom: string;
  contents: string[];
  fragile: boolean;
  unpacked: boolean;
  damageNote?: string;
  damagePhotoDataUrl?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface EmergencyCardData {
  utilityShutoffs: string;
  emergencyContacts: string;
  insurancePolicyNumbers: string;
  includeInsuranceOnCard: boolean;
  updatedAt: string;
}

export interface AiSettings {
  enabled: boolean;
  provider: 'local_heuristic' | 'custom_endpoint';
  endpointUrl?: string;
  redactPersonalData: boolean;
  requireConfirmation: boolean;
}

export interface BackupSnapshotMeta {
  id: string;
  createdAt: string;
  itemCount: number;
  encrypted: boolean;
  sizeBytes: number;
  note?: string;
}

export interface AppReminderRecord {
  id: string;
  entityType: 'item' | 'warranty' | 'amc' | 'chore' | 'renewal' | 'lending' | 'gas' | 'document';
  entityId: string;
  title: string;
  titleTa?: string;
  kind: 'warranty' | 'amc' | 'service' | 'chore' | 'renewal' | 'lending' | 'gas' | 'safety';
  mode: 'date' | 'usage' | 'both';
  dueDate?: string;
  intervalDays?: number;
  usageUnit?: string;
  currentUsage?: number;
  dueUsage?: number;
  intervalUsage?: number;
  avgDailyUsage?: number | null;
  recurring: boolean;
  leadDays: number[];
  important: boolean;
  enabled: boolean;
  snoozeUntil?: string;
  snoozeCount: number;
  maxSnoozes?: number;
  lastDoneDate?: string;
  lastDoneUsage?: number;
  lastSkippedDate?: string;
  skipReason?: string;
  assignedMemberId?: string;
  ruleSource?: string; // e.g. "Check your manual" or "User entered"
  completionHistory: Array<{ date: string; usage?: number; note?: string; photoDataUrl?: string; skipped?: boolean; skipReason?: string }>;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface VeeduExportBundle {
  format: 'veedu-backup';
  version: 1;
  exportedAt: string;
  locations: LocationNode[];
  items: Item[];
  documents: Omit<DocumentAttachment, 'encryptedData'>[];
  warranties: Warranty[];
  amcs: AmcContract[];
  serviceLogs: ServiceLog[];
  reminders: AppReminderRecord[];
  renewals: AdminRenewal[];
  gasLogs: GasCylinderLog[];
  checklists: ChecklistItem[];
  brands: BrandContact[];
  members: FamilyMember[];
  auditLogs: AuditLogEntry[];
  handovers: RentalHandover[];
  movingBoxes: MovingBox[];
  sharedLinks: SharedLinkRecord[];
  emergencyCard: EmergencyCardData;
}
