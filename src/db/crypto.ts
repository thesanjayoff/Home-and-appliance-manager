import { STORAGE_KEYS } from '../config';

const enc = new TextEncoder();
const dec = new TextDecoder();
const ENC_PREFIX = 've1:';
const KDF_ITERATIONS = 310_000;

let masterKey: CryptoKey | null = null;
let locked = false;
let valuablesUnlockedInSession = false;

export interface WrappedLockRecord {
  salt: string;
  iv: string;
  wrapped: string;
  iterations: number;
  createdAt: string;
}

export interface EncryptedBackupEnvelope {
  format: 'veedu-encrypted-backup';
  version: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
  createdAt: string;
  checksumSha256: string;
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function subtle(): SubtleCrypto {
  const c = globalThis.crypto;
  if (!c?.subtle) throw new Error('Web Crypto API is unavailable in this environment.');
  return c.subtle;
}

export function randomId(prefix = 'id'): string {
  const core = globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${core}`;
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  globalThis.crypto.getRandomValues(out);
  return out;
}

export function toBase64(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < view.length; i++) binary += String.fromCharCode(view[i]);
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const data = typeof input === 'string' ? enc.encode(input) : input;
  const digest = await subtle().digest('SHA-256', data as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function derivePassphraseKey(passphrase: string, salt: Uint8Array, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const baseKey = await subtle().importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function generateMasterKey(): Promise<CryptoKey> {
  return subtle().generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

async function exportKeyRaw(key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await subtle().exportKey('raw', key));
}

async function importKeyRaw(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey('raw', raw as BufferSource, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export function hasAppLock(): boolean {
  return !!getStorage()?.getItem(STORAGE_KEYS.appLock);
}

export function hasValuablesLock(): boolean {
  return !!getStorage()?.getItem(STORAGE_KEYS.valuablesLock);
}

export function isAppLocked(): boolean {
  return locked && !masterKey;
}

export function isValuablesUnlocked(): boolean {
  return !hasValuablesLock() || valuablesUnlockedInSession;
}

export function lockValuables(): void {
  valuablesUnlockedInSession = false;
}

export async function initCrypto(): Promise<'unlocked' | 'locked' | 'new'> {
  if (masterKey) return 'unlocked';
  const storage = getStorage();
  if (storage?.getItem(STORAGE_KEYS.appLock)) {
    locked = true;
    return 'locked';
  }
  const existing = storage?.getItem(STORAGE_KEYS.masterKey);
  if (existing) {
    try {
      masterKey = await importKeyRaw(fromBase64(existing));
      locked = false;
      return 'unlocked';
    } catch {
      storage?.removeItem(STORAGE_KEYS.masterKey);
    }
  }
  masterKey = await generateMasterKey();
  storage?.setItem(STORAGE_KEYS.masterKey, toBase64(await exportKeyRaw(masterKey)));
  locked = false;
  return 'new';
}

async function requireMasterKey(): Promise<CryptoKey> {
  if (!masterKey) {
    const status = await initCrypto();
    if (status === 'locked' || !masterKey) throw new Error('APP_LOCKED');
  }
  return masterKey;
}

export function isEncryptedString(value?: string | null): boolean {
  return !!value && value.startsWith(ENC_PREFIX);
}

export async function encryptText(plain: string | undefined | null): Promise<string> {
  if (!plain) return '';
  if (plain.startsWith(ENC_PREFIX)) return plain;
  const key = await requireMasterKey();
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(plain));
  return `${ENC_PREFIX}${toBase64(iv)}:${toBase64(ct)}`;
}

export async function decryptText(stored: string | undefined | null): Promise<string> {
  if (!stored) return '';
  if (!stored.startsWith(ENC_PREFIX)) return stored;
  try {
    const key = await requireMasterKey();
    const body = stored.slice(ENC_PREFIX.length);
    const sep = body.indexOf(':');
    if (sep < 1) return '';
    const iv = fromBase64(body.slice(0, sep));
    const ct = fromBase64(body.slice(sep + 1));
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, ct as BufferSource);
    return dec.decode(plain);
  } catch {
    return '';
  }
}

export async function encryptBytes(bytes: ArrayBuffer | Uint8Array): Promise<{ iv: string; data: ArrayBuffer }> {
  const key = await requireMasterKey();
  const iv = randomBytes(12);
  const payload = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const data = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, payload as BufferSource);
  return { iv: toBase64(iv), data };
}

export async function decryptBytes(ivB64: string, data: ArrayBuffer): Promise<ArrayBuffer> {
  const key = await requireMasterKey();
  return subtle().decrypt({ name: 'AES-GCM', iv: fromBase64(ivB64) as BufferSource }, key, data);
}

export async function enableAppLock(pin: string): Promise<void> {
  if (pin.trim().length < 4) throw new Error('PIN must be at least 4 characters.');
  const key = await requireMasterKey();
  const raw = await exportKeyRaw(key);
  const salt = randomBytes(16);
  const derived = await derivePassphraseKey(pin, salt);
  const iv = randomBytes(12);
  const wrapped = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, derived, raw as BufferSource);
  const record: WrappedLockRecord = {
    salt: toBase64(salt),
    iv: toBase64(iv),
    wrapped: toBase64(wrapped),
    iterations: KDF_ITERATIONS,
    createdAt: new Date().toISOString(),
  };
  getStorage()?.setItem(STORAGE_KEYS.appLock, JSON.stringify(record));
  getStorage()?.removeItem(STORAGE_KEYS.masterKey);
  locked = false;
}

export async function unlockAppWithPin(pin: string): Promise<boolean> {
  const raw = getStorage()?.getItem(STORAGE_KEYS.appLock);
  if (!raw) return false;
  try {
    const record = JSON.parse(raw) as WrappedLockRecord;
    const derived = await derivePassphraseKey(pin, fromBase64(record.salt), record.iterations || KDF_ITERATIONS);
    const keyBytes = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(record.iv) as BufferSource },
      derived,
      fromBase64(record.wrapped) as BufferSource,
    );
    masterKey = await importKeyRaw(new Uint8Array(keyBytes));
    locked = false;
    return true;
  } catch {
    return false;
  }
}

export async function disableAppLock(pin: string): Promise<boolean> {
  const ok = await unlockAppWithPin(pin);
  if (!ok || !masterKey) return false;
  getStorage()?.setItem(STORAGE_KEYS.masterKey, toBase64(await exportKeyRaw(masterKey)));
  getStorage()?.removeItem(STORAGE_KEYS.appLock);
  locked = false;
  return true;
}

export function lockApp(): void {
  if (hasAppLock()) {
    masterKey = null;
    locked = true;
    valuablesUnlockedInSession = false;
  }
}

export async function enableValuablesLock(pin: string): Promise<void> {
  if (pin.trim().length < 4) throw new Error('Valuables PIN must be at least 4 characters.');
  const salt = randomBytes(16);
  const derived = await derivePassphraseKey(pin, salt);
  const iv = randomBytes(12);
  const sentinel = enc.encode('veedu-valuables-ok');
  const wrapped = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, derived, sentinel);
  const record: WrappedLockRecord = {
    salt: toBase64(salt),
    iv: toBase64(iv),
    wrapped: toBase64(wrapped),
    iterations: KDF_ITERATIONS,
    createdAt: new Date().toISOString(),
  };
  getStorage()?.setItem(STORAGE_KEYS.valuablesLock, JSON.stringify(record));
  valuablesUnlockedInSession = true;
}

export async function unlockValuablesWithPin(pin: string): Promise<boolean> {
  const raw = getStorage()?.getItem(STORAGE_KEYS.valuablesLock);
  if (!raw) {
    valuablesUnlockedInSession = true;
    return true;
  }
  try {
    const record = JSON.parse(raw) as WrappedLockRecord;
    const derived = await derivePassphraseKey(pin, fromBase64(record.salt), record.iterations || KDF_ITERATIONS);
    const plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: fromBase64(record.iv) as BufferSource },
      derived,
      fromBase64(record.wrapped) as BufferSource,
    );
    const ok = dec.decode(plain) === 'veedu-valuables-ok';
    if (ok) valuablesUnlockedInSession = true;
    return ok;
  } catch {
    return false;
  }
}

export async function disableValuablesLock(pin: string): Promise<boolean> {
  const ok = await unlockValuablesWithPin(pin);
  if (!ok) return false;
  getStorage()?.removeItem(STORAGE_KEYS.valuablesLock);
  valuablesUnlockedInSession = true;
  return true;
}

export async function encryptBackupPayload(payload: unknown, passphrase: string): Promise<EncryptedBackupEnvelope> {
  if (passphrase.length < 6) throw new Error('Backup passphrase must be at least 6 characters.');
  const json = JSON.stringify(payload);
  const checksumSha256 = await sha256Hex(json);
  const salt = randomBytes(16);
  const key = await derivePassphraseKey(passphrase, salt);
  const iv = randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, enc.encode(json));
  return {
    format: 'veedu-encrypted-backup',
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: KDF_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(ct),
    createdAt: new Date().toISOString(),
    checksumSha256,
  };
}

export async function decryptBackupPayload<T = unknown>(envelope: EncryptedBackupEnvelope, passphrase: string): Promise<T> {
  if (envelope?.format !== 'veedu-encrypted-backup') {
    throw new Error('Invalid backup file format.');
  }
  const key = await derivePassphraseKey(passphrase, fromBase64(envelope.salt), envelope.iterations || KDF_ITERATIONS);
  const plainBuf = await subtle().decrypt(
    { name: 'AES-GCM', iv: fromBase64(envelope.iv) as BufferSource },
    key,
    fromBase64(envelope.ciphertext) as BufferSource,
  );
  const json = dec.decode(plainBuf);
  const checksum = await sha256Hex(json);
  if (envelope.checksumSha256 && checksum !== envelope.checksumSha256) {
    throw new Error('Backup integrity checksum mismatch.');
  }
  return JSON.parse(json) as T;
}

export function resetCryptoForTests(): void {
  masterKey = null;
  locked = false;
  valuablesUnlockedInSession = false;
}
