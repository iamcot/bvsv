import type { AuditFields, StoredAudit } from './chain.js';

export interface AuditRepo {
  /** Nối một dòng vào chuỗi trong một transaction, tuần tự hóa người ghi. */
  append(build: (prevHash: string) => { fields: AuditFields; hash: string }): Promise<void>;
  /** Đọc theo id tăng dần, từng lô. */
  readAll(): AsyncIterable<StoredAudit>;
  logAccess(e: { userId: string; entity: string; entityId: string; field: string }): Promise<void>;
}

export const AUDIT_REPO = Symbol('AUDIT_REPO');
