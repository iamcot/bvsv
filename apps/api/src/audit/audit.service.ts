import { Inject, Injectable } from '@nestjs/common';
import { AUDIT_REPO, type AuditRepo } from './audit.repo.js';
import { chainHash, findBrokenLink, GENESIS_HASH } from './chain.js';

export interface AuditEntry {
  actorUserId: string | null;
  action: string;
  entity: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  deviceId?: string | null;
}

@Injectable()
export class AuditService {
  constructor(@Inject(AUDIT_REPO) private readonly repo: AuditRepo) {}

  async append(e: AuditEntry): Promise<void> {
    // Không chép mật khẩu/token vào before/after: người gọi chỉ truyền dữ liệu đã lọc.
    await this.repo.append((prev) => {
      const fields = {
        at: new Date(),
        actorUserId: e.actorUserId,
        action: e.action,
        entity: e.entity,
        entityId: e.entityId,
        before: e.before ?? null,
        after: e.after ?? null,
        ip: e.ip ?? null,
        deviceId: e.deviceId ?? null,
      };
      return { fields, hash: chainHash(prev, fields) };
    });
  }

  /** Ghi lần xem dữ liệu nhạy cảm (CCCD đầy đủ, ảnh CCCD, ảnh khuôn mặt). */
  logAccess(userId: string, entity: string, entityId: string, field: string): Promise<void> {
    return this.repo.logAccess({ userId, entity, entityId, field });
  }

  /** null = chuỗi nguyên vẹn; ngược lại là id dòng đầu tiên bị sửa hoặc đứt chuỗi. */
  async verify(): Promise<bigint | null> {
    let prev = GENESIS_HASH;
    for await (const r of this.repo.readAll()) {
      if (findBrokenLink([r], prev) !== null) return r.id;
      prev = r.hash;
    }
    return null;
  }
}
