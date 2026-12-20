import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../../db/db';
import { initCrypto, isEncryptedString, resetCryptoForTests } from '../../db/crypto';
import { seedDemoHousehold } from '../../db/demo';
import { exportFullBundle, restoreFullBundle, softDelete, restoreRecord } from '../../db/repo';
import { detectRepeatFailure, evaluateAmcContract } from '../service';

describe('demo household, soft delete, and backup restore', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetCryptoForTests();
    await initCrypto();
  });

  it('seeds exactly 80 encrypted demo items with missed AMC visit and repeat repair case', async () => {
    const seeded = await seedDemoHousehold(true);
    expect(seeded).toBe(true);
    const items = await db.items.toArray();
    expect(items).toHaveLength(80);
    expect(isEncryptedString(items[0].serialNumber)).toBe(true);

    const amcs = await db.amcs.toArray();
    expect(amcs.some((a) => evaluateAmcContract(a).hasMissedVisits)).toBe(true);

    const logs = await db.serviceLogs.toArray();
    const wm = items.find((i) => i.name.includes('Washing Machine'))!;
    expect(detectRepeatFailure(wm.id, logs).isRepeatedFailure).toBe(true);

    // Soft delete & restore
    await softDelete('items', wm.id, wm.name);
    expect((await db.items.get(wm.id))?.deletedAt).toBeTruthy();
    await restoreRecord('items', wm.id, wm.name);
    expect((await db.items.get(wm.id))?.deletedAt).toBeUndefined();

    // Full export & restore round-trip
    const bundle = await exportFullBundle();
    expect(bundle.items).toHaveLength(80);
    const restoredCount = await restoreFullBundle(bundle, 'replace');
    expect(restoredCount).toBe(80);
    expect(await db.items.count()).toBe(80);
  });
});
