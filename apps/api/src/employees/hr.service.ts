import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { accountsOfEmployees } from '@bvsv/core';
import { workDateOf } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere } from '../scope/scope-where.js';

type ContractType = 'probation' | 'fixed_term' | 'indefinite' | 'seasonal';
export interface LaborContractInput {
  contractNo: string;
  type: ContractType;
  startDate: string;
  endDate?: string | null;
  salaryNote?: string | null;
  fileKey?: string | null;
}
export type EndReason = 'resigned' | 'abandoned' | 'terminated' | 'contract_end';

/** Nhân sự mở rộng (D1): hợp đồng lao động, tiếp nhận (duyệt/từ chối) và nghỉ việc. */
@Injectable()
export class HrService {
  constructor(
    private readonly audit: AuditService,
    private readonly ctx: AuthContextService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async emp(a: AuthContext, id: string) {
    return found(
      await this.db.employee.findFirst({
        where: { AND: [{ id }, employeeWhere(a.scope)] },
        include: { person: { select: { fullName: true } } },
      }),
      'Không tìm thấy nhân viên',
    );
  }

  // ---- Hợp đồng lao động ----------------------------------------------------
  private view(c: {
    id: string;
    employeeId: string;
    contractNo: string;
    type: string;
    startDate: Date;
    endDate: Date | null;
    salaryNote: string | null;
    status: string;
    fileKey: string | null;
    createdAt: Date;
  }) {
    return {
      id: c.id,
      employeeId: c.employeeId,
      contractNo: c.contractNo,
      type: c.type,
      startDate: fromDate(c.startDate),
      endDate: fromDate(c.endDate),
      salaryNote: c.salaryNote,
      status: c.status,
      fileKey: c.fileKey,
      createdAt: c.createdAt.toISOString(),
    };
  }

  private check(type: string, start: string, end: string | null | undefined) {
    if (type === 'indefinite') {
      if (end) throw new BadRequestException('Hợp đồng không thời hạn không có ngày kết thúc');
    } else if (!end) throw new BadRequestException('Hợp đồng có thời hạn cần ngày kết thúc');
    if (end && end < start) throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
  }

  async listContracts(a: AuthContext, employeeId: string) {
    await this.emp(a, employeeId);
    const rows = await this.db.laborContract.findMany({
      where: { employeeId },
      orderBy: { startDate: 'desc' },
    });
    return rows.map((c) => this.view(c));
  }

  async createContract(a: AuthContext, employeeId: string, i: LaborContractInput, ip?: string) {
    await this.emp(a, employeeId);
    this.check(i.type, i.startDate, i.endDate);
    const row = await this.db.laborContract.create({
      data: {
        employeeId,
        contractNo: i.contractNo,
        type: i.type,
        startDate: toDate(i.startDate),
        endDate: i.endDate ? toDate(i.endDate) : null,
        salaryNote: i.salaryNote ?? null,
        fileKey: i.fileKey ?? null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'labor_contract.create',
      entity: 'labor_contract',
      entityId: row.id,
      after: {
        employeeId,
        contractNo: i.contractNo,
        type: i.type,
        startDate: i.startDate,
        endDate: i.endDate,
      },
      ip,
    });
    return this.view(row);
  }

  async updateContract(
    a: AuthContext,
    id: string,
    i: Partial<LaborContractInput> & { status?: 'active' | 'expired' | 'terminated' },
    ip?: string,
  ) {
    const before = found(await this.db.laborContract.findUnique({ where: { id } }));
    await this.emp(a, before.employeeId);
    const type = i.type ?? before.type;
    const start = i.startDate ?? (fromDate(before.startDate) as string);
    const end = i.endDate === undefined ? fromDate(before.endDate) : i.endDate;
    this.check(type, start, end);
    const row = await this.db.laborContract.update({
      where: { id },
      data: {
        contractNo: i.contractNo,
        type: i.type,
        startDate: i.startDate ? toDate(i.startDate) : undefined,
        endDate: i.endDate === undefined ? undefined : i.endDate ? toDate(i.endDate) : null,
        salaryNote: i.salaryNote,
        fileKey: i.fileKey,
        status: i.status,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'labor_contract.update',
      entity: 'labor_contract',
      entityId: id,
      before: { status: before.status, endDate: fromDate(before.endDate) },
      after: i,
      ip,
    });
    return this.view(row);
  }

  /** Hợp đồng còn hiệu lực sắp hết hạn trong `days` ngày tới (trong phạm vi quyền). */
  async expiring(a: AuthContext, days: number, q: { page: number; pageSize: number }) {
    const today = toDate(workDateOf(a.scope.at));
    const until = new Date(today.getTime() + days * 86_400_000);
    const where = {
      status: 'active' as const,
      endDate: { gte: today, lte: until },
      employee: { AND: [employeeWhere(a.scope)] },
    };
    const [rows, total] = await Promise.all([
      this.db.laborContract.findMany({
        where,
        include: { employee: { select: { id: true, code: true, person: { select: { fullName: true } } } } },
        orderBy: { endDate: 'asc' },
        ...skipTake(q),
      }),
      this.db.laborContract.count({ where }),
    ]);
    return paged(
      rows.map((c) => ({
        ...this.view(c),
        employee: { id: c.employee.id, fullName: c.employee.person.fullName },
        daysLeft: Math.round(((c.endDate as Date).getTime() - today.getTime()) / 86_400_000),
      })),
      total,
      q,
    );
  }

  // ---- Tiếp nhận ------------------------------------------------------------
  async approve(a: AuthContext, id: string, i: { note?: string; standby?: boolean }, ip?: string) {
    const e = await this.emp(a, id);
    if (e.status !== 'pending') throw new ConflictException('Hồ sơ không ở trạng thái chờ duyệt');
    const status = i.standby ? 'standby' : 'active';
    await this.db.employee.update({ where: { id }, data: { status, onboardingNote: i.note ?? null } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.approve',
      entity: 'employee',
      entityId: id,
      before: { status: 'pending' },
      after: { status, note: i.note ?? null },
      ip,
    });
    return { id, status };
  }

  async reject(a: AuthContext, id: string, note: string, ip?: string) {
    const e = await this.emp(a, id);
    if (e.status !== 'pending') throw new ConflictException('Hồ sơ không ở trạng thái chờ duyệt');
    await this.db.employee.update({ where: { id }, data: { status: 'rejected', onboardingNote: note } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.reject',
      entity: 'employee',
      entityId: id,
      before: { status: 'pending' },
      after: { status: 'rejected', note },
      ip,
    });
    return { id, status: 'rejected' };
  }

  // ---- Nghỉ việc ------------------------------------------------------------
  /**
   * Cho nghỉ việc: đóng kỳ làm việc, kết thúc biên chế và hợp đồng lao động, xoay mã QR (thẻ cũ vô hiệu), khóa tài khoản
   * gắn với nhân viên, hủy các ca và lệnh điều động tương lai chưa có lượt chấm.
   */
  async terminate(
    a: AuthContext,
    id: string,
    i: { endDate: string; endReason: EndReason; note?: string },
    ip?: string,
  ) {
    const e = await this.emp(a, id);
    if (!['active', 'suspended', 'standby'].includes(e.status))
      throw new ConflictException('Nhân viên không ở trạng thái đang làm việc');
    const period = await this.db.employmentPeriod.findFirst({
      where: { employeeId: id, endDate: null },
      orderBy: { startDate: 'desc' },
    });
    if (period && i.endDate < (fromDate(period.startDate) as string))
      throw new BadRequestException('Ngày nghỉ trước ngày bắt đầu làm việc');
    const end = toDate(i.endDate);
    const status = i.endReason === 'abandoned' ? 'abandoned' : 'resigned';
    const users = await accountsOfEmployees(this.db, [id]);
    await this.db.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: { status, qrToken: randomBytes(24).toString('base64url') },
      });
      if (period)
        await tx.employmentPeriod.update({
          where: { id: period.id },
          data: { endDate: end, endReason: i.endReason, note: i.note ?? null },
        });
      await tx.assignment.updateMany({
        where: { employeeId: id, OR: [{ toDate: null }, { toDate: { gt: end } }] },
        data: { toDate: end },
      });
      await tx.laborContract.updateMany({
        where: { employeeId: id, status: 'active' },
        data: { status: 'terminated' },
      });
      // Ca sau ngày nghỉ chưa có lượt chấm: hủy.
      const future = await tx.rosterEntry.findMany({
        where: { employeeId: id, workDate: { gt: end }, status: 'planned' },
        select: { id: true },
      });
      const punched = await tx.attendanceEvent.findMany({
        where: { rosterEntryId: { in: future.map((r) => r.id) } },
        select: { rosterEntryId: true },
      });
      const skip = new Set(punched.map((p) => p.rosterEntryId));
      const cancel = future.map((r) => r.id).filter((x) => !skip.has(x));
      if (cancel.length)
        await tx.rosterEntry.updateMany({ where: { id: { in: cancel } }, data: { status: 'cancelled' } });
      if (users.length)
        await tx.user.updateMany({ where: { id: { in: users } }, data: { status: 'locked' } });
    });
    for (const u of users) await this.ctx.invalidate(u);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.terminate',
      entity: 'employee',
      entityId: id,
      before: { status: e.status },
      after: { status, endDate: i.endDate, endReason: i.endReason },
      ip,
    });
    return { id, status, endDate: i.endDate, endReason: i.endReason };
  }

  /** Danh sách nhân viên đã nghỉ trong khoảng ngày (theo kỳ làm việc đã đóng), lọc theo lý do. */
  async resigned(
    a: AuthContext,
    q: { page: number; pageSize: number; from?: string; to?: string; reason?: EndReason; q?: string },
  ) {
    const where = {
      endDate: {
        not: null,
        ...(q.from ? { gte: toDate(q.from) } : {}),
        ...(q.to ? { lte: toDate(q.to) } : {}),
      },
      ...(q.reason ? { endReason: q.reason } : {}),
      employee: {
        AND: [
          employeeWhere(a.scope),
          { status: { in: ['resigned' as const, 'abandoned' as const] } },
          q.q ? { person: { fullName: { contains: q.q } } } : {},
        ],
      },
    };
    const [rows, total] = await Promise.all([
      this.db.employmentPeriod.findMany({
        where,
        include: {
          employee: {
            select: {
              id: true,
              code: true,
              orgUnit: { select: { id: true, code: true, name: true } },
              person: { select: { fullName: true } },
            },
          },
        },
        orderBy: { endDate: 'desc' },
        ...skipTake(q),
      }),
      this.db.employmentPeriod.count({ where }),
    ]);
    return paged(
      rows.map((p) => ({
        employeeId: p.employee.id,
        fullName: p.employee.person.fullName,
        code: p.employee.code,
        orgUnit: p.employee.orgUnit,
        startDate: fromDate(p.startDate),
        endDate: fromDate(p.endDate),
        endReason: p.endReason,
        note: p.note,
      })),
      total,
      q,
    );
  }
}
