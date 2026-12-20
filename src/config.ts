/**
 * Single source of truth for app branding and storage keys.
 * Rename APP_NAME / APP_NAME_TA here to rebrand the entire app.
 */
export const APP_CONFIG = {
  name: 'Veedu',
  nameTa: 'வீடு',
  slug: 'veedu',
  version: '1.0.0',
  tagline: 'Private home & appliance manager',
  taglineTa: 'தனிப்பட்ட வீடு & சாதன மேலாளர்',
  currency: 'INR',
  currencySymbol: '₹',
  localeDefault: 'en' as 'en' | 'ta',
  storagePrefix: 'veedu_v1',
  electricityEstimatorUrl: 'https://minkattanam.local',
  maxAttachmentBytes: 15 * 1024 * 1024,
  maxImageDimension: 1600,
  compressedImageQuality: 0.76,
  repeatFailureWindowDays: 180,
  repeatFailureCountThreshold: 3,
} as const;

export const APP_NAME = APP_CONFIG.name;
export const APP_NAME_TA = APP_CONFIG.nameTa;

export const STORAGE_KEYS = {
  masterKey: `${APP_CONFIG.storagePrefix}_master_key`,
  appLock: `${APP_CONFIG.storagePrefix}_app_lock`,
  valuablesLock: `${APP_CONFIG.storagePrefix}_valuables_lock`,
  language: `${APP_CONFIG.storagePrefix}_lang`,
  theme: `${APP_CONFIG.storagePrefix}_theme`,
  activeMember: `${APP_CONFIG.storagePrefix}_member`,
  guestMode: `${APP_CONFIG.storagePrefix}_guest_mode`,
  quietHours: `${APP_CONFIG.storagePrefix}_quiet_hours`,
  aiSettings: `${APP_CONFIG.storagePrefix}_ai_settings`,
  lastBackupAt: `${APP_CONFIG.storagePrefix}_last_backup_at`,
  seeded: `${APP_CONFIG.storagePrefix}_demo_seeded`,
} as const;
