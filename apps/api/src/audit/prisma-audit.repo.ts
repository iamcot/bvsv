import type { Prisma, PrismaClient } from '@bvsv/db';
import type { AuditRepo } from './audit.repo.js';
import { GENESIS_HASH, type AuditFields, type StoredAudit } from './chain.js';

export class PrismaAuditRepo implements AuditRepo {
  constructor(private readonly db: () => PrismaClient) {}

  async append(build: (prevHash: string) => { fields: AuditFields; hash: string }): Promise<void> {
    await this.db().$transaction(async (tx) => {
      // Khóa dòng cuối để hai người ghi không cùng nối vào một prevHash.
      const last = await tx.$queryRaw<
        { hash: string }[]
      >`SELECT hash FROM audit_logs ORDER BY id DESC LIMIT 1 FOR UPDATE`;
      const prev = last[0]?.hash ?? GENESIS_HASH;
      const { fields, hash } = build(prev);
      await tx.auditLog.create({
        data: {
          at: fields.at,
          actorUserId: fields.actorUserId,
          action: fields.action,
          entity: fields.entity,
          entityId: fields.entityId,
          before: (fields.before ?? undefined) as Prisma.InputJsonValue | undefined,
          after: (fields.after ?? undefined) as Prisma.InputJsonValue | undefined,
          ip: fields.ip,
          deviceId: fields.deviceId,
          prevHash: prev,
          hash,
        },
      });
    });
  }

  async *readAll(): AsyncIterable<StoredAudit> {
    let after = 0n;
    for (;;) {
      const rows = await this.db().auditLog.findMany({
        where: { id: { gt: after } },
        orderBy: { id: 'asc' },
        take: 1000,
      });
      if (rows.length === 0) return;
      for (const r of rows) {
        yield {
          id: r.id,
          at: r.at,
          actorUserId: r.actorUserId,
          action: r.action,
          entity: r.entity,
          entityId: r.entityId,
          before: r.before,
          after: r.after,
          ip: r.ip,
          deviceId: r.deviceId,
          prevHash: r.prevHash,
          hash: r.hash,
        };
        after = r.id;
      }
    }
  }

  async logAccess(e: { userId: string; entity: string; entityId: string; field: string }): Promise<void> {
    await this.db().accessLog.create({ data: e });
  }
}
