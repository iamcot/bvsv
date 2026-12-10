import type { Prisma, PrismaClient } from '@bvsv/db';
import type { AuditRepo } from './audit.repo.js';
import { GENESIS_HASH, type AuditFields, type StoredAudit } from './chain.js';

/** Deadlock (1213) hoặc xung đột ghi (P2034) khi nhiều người ghi nhật ký cùng lúc. */
const isContention = (e: unknown): boolean =>
  (e as { code?: string }).code === 'P2034' ||
  /Deadlock|1213|write conflict/i.test(String((e as Error).message));

export class PrismaAuditRepo implements AuditRepo {
  constructor(private readonly db: () => PrismaClient) {}

  /** Ghi song song có thể va chạm khóa (deadlock/write conflict, P2034): thử lại vài lần với độ trễ ngẫu nhiên. */
  async append(build: (prevHash: string) => { fields: AuditFields; hash: string }): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      try {
        await this.appendOnce(build);
        return;
      } catch (e) {
        if (!isContention(e) || attempt >= 8) throw e;
        await new Promise((r) => setTimeout(r, 5 + Math.random() * 25 * attempt));
      }
    }
  }

  private async appendOnce(
    build: (prevHash: string) => { fields: AuditFields; hash: string },
  ): Promise<void> {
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
