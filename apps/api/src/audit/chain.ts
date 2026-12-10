import { createHash } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

export interface AuditFields {
  at: Date;
  actorUserId: string | null;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  ip: string | null;
  deviceId: string | null;
}

/** JSON ổn định: khóa sắp xếp, để băm không phụ thuộc thứ tự khóa. */
export function canonicalJson(v: unknown): string {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

/** hash = sha256(prevHash + nội dung chuẩn hóa). */
export function chainHash(prevHash: string, f: AuditFields): string {
  const body = canonicalJson({
    at: f.at.toISOString(),
    actorUserId: f.actorUserId,
    action: f.action,
    entity: f.entity,
    entityId: f.entityId,
    before: f.before ?? null,
    after: f.after ?? null,
    ip: f.ip,
    deviceId: f.deviceId,
  });
  return createHash('sha256').update(prevHash).update(body).digest('hex');
}

export interface StoredAudit extends AuditFields {
  id: bigint;
  prevHash: string;
  hash: string;
}

/** Kiểm chuỗi theo thứ tự id; trả id dòng đầu tiên bị sửa/đứt, hoặc null nếu nguyên vẹn. */
export function findBrokenLink(rows: Iterable<StoredAudit>, startPrev = GENESIS_HASH): bigint | null {
  let prev = startPrev;
  for (const r of rows) {
    if (r.prevHash !== prev || chainHash(prev, r) !== r.hash) return r.id;
    prev = r.hash;
  }
  return null;
}
