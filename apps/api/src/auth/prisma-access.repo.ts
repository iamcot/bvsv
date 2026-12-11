import type { Grants, ScopeInput } from '@bvsv/shared';
import type { PrismaClient } from '@bvsv/db';
import type { AccessRepo, UserRecord } from './access.repo.js';

const ymd = (d: Date): string => d.toISOString().slice(0, 10);

export class PrismaAccessRepo implements AccessRepo {
  constructor(private readonly db: () => PrismaClient) {}

  private toRecord(u: {
    id: string;
    username: string;
    fullName: string;
    passwordHash: string;
    status: string;
    mustChangePassword: boolean;
  }): UserRecord {
    return {
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      passwordHash: u.passwordHash,
      status: u.status as UserRecord['status'],
      mustChangePassword: u.mustChangePassword,
    };
  }

  async findUserByUsername(username: string): Promise<UserRecord | null> {
    const u = await this.db().user.findUnique({ where: { username } });
    return u && this.toRecord(u);
  }
  async findUserById(id: string): Promise<UserRecord | null> {
    const u = await this.db().user.findUnique({ where: { id } });
    return u && this.toRecord(u);
  }
  async recordLoginFailure(userId: string): Promise<void> {
    await this.db().user.update({ where: { id: userId }, data: { failedLogins: { increment: 1 } } });
  }
  async recordLoginSuccess(userId: string, at: Date): Promise<void> {
    await this.db().user.update({ where: { id: userId }, data: { failedLogins: 0, lastLoginAt: at } });
  }
  async setPasswordHash(userId: string, hash: string, mustChange = false): Promise<void> {
    await this.db().user.update({
      where: { id: userId },
      data: { passwordHash: hash, mustChangePassword: mustChange },
    });
  }
  async deviceUsable(deviceId: string, userId: string): Promise<boolean> {
    const d = await this.db().device.findUnique({ where: { id: deviceId } });
    return d === null || (d.userId === userId && d.status !== 'revoked');
  }

  async createSession(s: {
    id: string;
    userId: string;
    deviceId: string | null;
    expiresAt: Date;
  }): Promise<void> {
    await this.db().session.create({ data: s });
  }
  async findSession(id: string) {
    return this.db().session.findUnique({ where: { id } });
  }
  async deleteSession(id: string): Promise<boolean> {
    const r = await this.db().session.deleteMany({ where: { id } });
    return r.count === 1;
  }
  async deleteUserSessions(userId: string, exceptId?: string): Promise<string[]> {
    const rows = await this.db().session.findMany({
      where: { userId, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    await this.db().session.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
    return rows.map((r) => r.id);
  }

  async permissionsOf(userId: string): Promise<string[]> {
    const rows = await this.db().userRole.findMany({ where: { userId }, include: { role: true } });
    const out = new Set<string>();
    for (const r of rows) for (const p of r.role.permissions as string[]) out.add(p);
    return [...out];
  }

  private async grantsOf(userId: string): Promise<Grants> {
    const [roles, sites] = await Promise.all([
      this.db().userRole.findMany({ where: { userId }, include: { role: true } }),
      this.db().userSite.findMany({ where: { userId } }),
    ]);
    return {
      roles: roles.map((r) => ({ roleCode: r.role.code, orgUnitId: r.orgUnitId })),
      userSites: sites.map((s) => ({
        siteId: s.siteId,
        fromDate: ymd(s.fromDate),
        toDate: s.toDate ? ymd(s.toDate) : null,
      })),
    };
  }

  async scopeInputOf(userId: string, at: Date): Promise<ScopeInput> {
    const [units, sites, own, delegations] = await Promise.all([
      this.db().orgUnit.findMany({ where: { isActive: true }, select: { id: true, parentId: true } }),
      this.db().site.findMany({ select: { id: true, orgUnitId: true } }),
      this.grantsOf(userId),
      this.db().delegation.findMany({ where: { toUserId: userId, fromAt: { lte: at }, toAt: { gt: at } } }),
    ]);
    const delegated = await Promise.all(
      delegations.map(async (d) => ({
        fromAt: d.fromAt,
        toAt: d.toAt,
        grants: await this.grantsOf(d.fromUserId),
      })),
    );
    return { userId, units, sites, own, delegations: delegated };
  }
}
