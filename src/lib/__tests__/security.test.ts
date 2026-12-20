import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  decryptBackupPayload,
  decryptText,
  disableAppLock,
  enableAppLock,
  enableValuablesLock,
  encryptBackupPayload,
  encryptText,
  initCrypto,
  isAppLocked,
  isEncryptedString,
  isValuablesUnlocked,
  lockApp,
  lockValuables,
  resetCryptoForTests,
  sha256Hex,
  unlockAppWithPin,
  unlockValuablesWithPin,
} from '../../db/crypto';
import { createSharedLink, csvSafeCell, isSharedLinkValid, sanitizeText, validateUploadedFile } from '../security';

describe('crypto & security', () => {
  beforeEach(() => {
    localStorage.clear();
    resetCryptoForTests();
  });

  it('encrypts and decrypts sensitive strings with AES-GCM', async () => {
    await initCrypto();
    const cipher = await encryptText('SN-LG-2026-998811');
    expect(isEncryptedString(cipher)).toBe(true);
    expect(cipher).not.toContain('998811');
    expect(await decryptText(cipher)).toBe('SN-LG-2026-998811');
  });

  it('locks and unlocks app using PIN-wrapped master key', async () => {
    await initCrypto();
    const cipher = await encryptText('33AABCU9603R1ZM');
    await enableAppLock('2580');
    lockApp();
    expect(isAppLocked()).toBe(true);
    expect(await unlockAppWithPin('0000')).toBe(false);
    expect(await unlockAppWithPin('2580')).toBe(true);
    expect(await decryptText(cipher)).toBe('33AABCU9603R1ZM');
    expect(await disableAppLock('2580')).toBe(true);
  });

  it('supports a separate lock for Jewellery & Valuables', async () => {
    await enableValuablesLock('9944');
    lockValuables();
    expect(isValuablesUnlocked()).toBe(false);
    expect(await unlockValuablesWithPin('1234')).toBe(false);
    expect(await unlockValuablesWithPin('9944')).toBe(true);
    expect(isValuablesUnlocked()).toBe(true);
  });

  it('encrypts, checksums, and decrypts backup envelopes', async () => {
    const payload = { items: [{ id: '1', name: 'Mixer' }] };
    const env = await encryptBackupPayload(payload, 'strongpassphrase');
    expect(env.format).toBe('veedu-encrypted-backup');
    const restored = await decryptBackupPayload<typeof payload>(env, 'strongpassphrase');
    expect(restored).toEqual(payload);
    await expect(decryptBackupPayload(env, 'wrongpass')).rejects.toThrow();
  });

  it('computes deterministic SHA-256 hashes', async () => {
    const h1 = await sha256Hex('handover-v1');
    const h2 = await sha256Hex('handover-v1');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
  });

  it('validates untrusted uploads and neutralizes CSV/text injection', () => {
    expect(validateUploadedFile({ name: 'bad.svg', type: 'image/svg+xml', size: 100 }).ok).toBe(false);
    expect(
      validateUploadedFile(
        { name: 'fake.pdf', type: 'application/pdf', size: 200 },
        new Uint8Array([0x00, 0x01, 0x02, 0x03]),
      ).ok,
    ).toBe(false);
    expect(
      validateUploadedFile(
        { name: 'inv.pdf', type: 'application/pdf', size: 200 },
        new Uint8Array([0x25, 0x50, 0x44, 0x46]),
      ).ok,
    ).toBe(true);
    expect(csvSafeCell('=cmd|calc')).toBe("'=cmd|calc");
    expect(sanitizeText('<script>alert(1)</script>LG AC')).toBe('LG AC');
  });

  it('issues high-entropy expiring and revocable share links', () => {
    const link = createSharedLink('handover', 'ho_1', 'Flat 3B handover', 1);
    expect(link.token).toHaveLength(64);
    expect(isSharedLinkValid(link)).toBe(true);
    expect(isSharedLinkValid({ ...link, revokedAt: new Date().toISOString() })).toBe(false);
    expect(isSharedLinkValid(link, new Date(Date.now() + 2 * 3_600_000).toISOString())).toBe(false);
  });
});
