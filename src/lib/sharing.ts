import type { FamilyMember, Item, ServiceLog } from '../types';

export function canMemberViewItem(member: FamilyMember | undefined, item: Item): boolean {
  if (!member) return true;
  if (member.role === 'owner') return true;
  if (member.hiddenCategories?.includes(item.category)) return false;
  if (item.hiddenFromMemberIds?.includes(member.id)) return false;
  return true;
}

export function canMemberEdit(member: FamilyMember | undefined): boolean {
  if (!member) return true;
  return member.role === 'owner' || member.role === 'editor';
}

export interface MergeConflict {
  entityId: string;
  field: string;
  localValue: unknown;
  remoteValue: unknown;
  resolvedTo: 'local' | 'remote';
  resolvedAt: string;
}

/**
 * Field-level deterministic merge for E2EE sync between family devices.
 * Preserves conflict history and chooses the newer record's updated value.
 */
export function mergeRecordFieldLevel<T extends { id: string; updatedAt: string }>(
  local: T,
  remote: T,
): { merged: T; conflicts: MergeConflict[] } {
  const localTime = new Date(local.updatedAt).getTime();
  const remoteTime = new Date(remote.updatedAt).getTime();
  const winner: 'local' | 'remote' = remoteTime > localTime ? 'remote' : 'local';
  const merged = { ...(winner === 'remote' ? local : remote) } as T;
  const conflicts: MergeConflict[] = [];
  const allKeys = new Set([...Object.keys(local), ...Object.keys(remote)]);

  for (const key of allKeys) {
    const k = key as keyof T;
    if (key === 'updatedAt') {
      (merged as Record<string, unknown>)[key] = remoteTime > localTime ? remote.updatedAt : local.updatedAt;
      continue;
    }
    const lv = local[k];
    const rv = remote[k];
    const same = JSON.stringify(lv) === JSON.stringify(rv);
    if (same) {
      merged[k] = lv;
    } else if (lv === undefined) {
      merged[k] = rv;
    } else if (rv === undefined) {
      merged[k] = lv;
    } else {
      merged[k] = winner === 'remote' ? rv : lv;
      conflicts.push({
        entityId: local.id,
        field: key,
        localValue: lv,
        remoteValue: rv,
        resolvedTo: winner,
        resolvedAt: new Date().toISOString(),
      });
    }
  }

  return { merged, conflicts };
}

/** Append-only merge for service logs & audit logs (union by ID, never silently drop logs). */
export function mergeAppendOnlyLogs<T extends { id: string; updatedAt?: string; timestamp?: string }>(
  local: T[],
  remote: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of local) map.set(item.id, item);
  for (const item of remote) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const a = existing.updatedAt || existing.timestamp || '';
      const b = item.updatedAt || item.timestamp || '';
      if (b > a) map.set(item.id, item);
    }
  }
  return Array.from(map.values());
}

export function mergeServiceLogs(local: ServiceLog[], remote: ServiceLog[]): ServiceLog[] {
  return mergeAppendOnlyLogs(local, remote).sort((a, b) => b.complaintDate.localeCompare(a.complaintDate));
}
