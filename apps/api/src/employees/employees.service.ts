import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { decryptField, encryptField, hashIdentifier, loadEncryptionKey, Prisma } from '@bvsv/db';
import { hasPermission, workDateOf, type Dossier } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, paged, skipTake, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere, siteWhere } from '../scope/scope-where.js';

/** Mã nhân viên mặc định là số CCCD (Q5): che còn 4 số cuối nếu không có quyền xem đầy đủ. */
export const maskCode = (code: string): string =>
  /^\d{9,12}$/.test(code) ? `${'•'.repeat(code.length - 4)}${code.slice(-4)}` : code;

export interface EmployeeQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby' | 'pending' | 'rejected';
  kind?: 'official' | 'probation' | 'seasonal';
  orgUnitId?: string;
  siteId?: string;
}

/** Thông tin cá nhân sửa được (in trong lệnh điều động). null = xóa. */
export interface PersonPatch {
  phone?: string | null;
  dob?: string | null;
  education?: string | null;
  cccdIssuedAt?: string | null;
  cccdIssuedPlace?: string | null;
  permanentAddress?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  /** Cần quyền xem dữ liệu nhạy cảm. */
  healthNote?: string | null;
  healthCheckedAt?: string | null;
  gender?: string | null;
  hometown?: string | null;
  /** Cần quyền xem dữ liệu nhạy cảm. */
  previousAddress?: string | null;
  relativePhone?: string | null;
}

/** Thông tin theo lần làm việc, ngoài trạng thái và chức danh. */
export interface EmploymentPatch {
  company?: string | null;
  staffNo?: string | null;
  officerId?: string | null;
  /** Cần quyền xem dữ liệu nhạy cảm. */
  socialInsuranceNo?: string | null;
  socialInsuranceFrom?: string | null;
  insuranceNote?: string | null;
  dossier?: Dossier | null;
}

export interface CreateEmployee {
  fullName: string;
  cccd: string;
  dob?: string;
  gender?: string;
  phone?: string;
  hometown?: string;
  orgUnitId: string;
  title?: string;
  kind?: 'official' | 'probation' | 'seasonal';
  division?: 'guard' | 'office';
  startDate: string;
  /** true = hồ sơ tiếp nhận chờ duyệt (trạng thái `pending`). */
  onboarding?: boolean;
}

@Injectable()
export class EmployeesService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  private sensitive(a: AuthContext): boolean {
    return hasPermission(a.permissions, 'people.sensitive.read');
  }
  private today(a: AuthContext): Date {
    return toDate(workDateOf(a.scope.at));
  }

  private view(
    a: AuthContext,
    e: {
      id: string;
      code: string;
      title: string | null;
      kind: string;
      division: string;
      status: string;
      shiftRule: string;
      preferredShiftId: string | null;
      faceStatus: string;
      orgUnit: { id: string; code: string; name: string };
      person: {
        fullName: string;
        cccdLast4: string;
        phone: string | null;
        dob: Date | null;
        gender: string | null;
      };
      assignments?: {
        id: string;
        siteId: string;
        postId: string | null;
        fromDate: Date;
        toDate: Date | null;
        site: { id: string; code: string; name: string; customer?: { name: string } };
      }[];
    },
  ) {
    const sens = this.sensitive(a);
    return {
      id: e.id,
      code: sens ? e.code : maskCode(e.code),
      fullName: e.person.fullName,
      cccdMasked: `${'•'.repeat(8)}${e.person.cccdLast4}`,
      phone: e.person.phone,
      dob: fromDate(e.person.dob),
      gender: e.person.gender,
      title: e.title,
      kind: e.kind,
      division: e.division,
      status: e.status,
      shiftRule: e.shiftRule,
      preferredShiftId: e.preferredShiftId,
      faceStatus: e.faceStatus,
      orgUnit: e.orgUnit,
      assignments: e.assignments?.map((x) => ({
        id: x.id,
        site: x.site,
        postId: x.postId,
        fromDate: fromDate(x.fromDate),
        toDate: fromDate(x.toDate),
      })),
    };
  }

  private activeAssignmentWhere(a: AuthContext) {
    const day = this.today(a);
    return { fromDate: { lte: day }, OR: [{ toDate: null }, { toDate: { gte: day } }] };
  }

  async list(a: AuthContext, q: EmployeeQuery) {
    // Lọc theo mục tiêu/đơn vị chỉ thu hẹp thêm trong phạm vi, không bao giờ mở rộng.
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) return paged([], 0, q);
    const subtree = q.orgUnitId ? await this.subtree(q.orgUnitId) : undefined;
    const where = {
      AND: [
        employeeWhere(a.scope),
        q.status ? { status: q.status } : {},
        q.kind ? { kind: q.kind } : {},
        subtree ? { orgUnitId: { in: subtree } } : {},
        q.siteId ? { assignments: { some: { siteId: q.siteId, ...this.activeAssignmentWhere(a) } } } : {},
        q.q ? { OR: [{ person: { fullName: { contains: q.q } } }, { code: q.q }] } : {},
      ],
    };
    const include = {
      orgUnit: { select: { id: true, code: true, name: true } },
      person: { select: { fullName: true, cccdLast4: true, phone: true, dob: true, gender: true } },
      assignments: {
        where: this.activeAssignmentWhere(a),
        select: {
          id: true,
          siteId: true,
          postId: true,
          fromDate: true,
          toDate: true,
          site: { select: { id: true, code: true, name: true, customer: { select: { name: true } } } },
        },
      },
    };
    const [rows, total] = await Promise.all([
      this.db.employee.findMany({ where, include, orderBy: { person: { fullName: 'asc' } }, ...skipTake(q) }),
      this.db.employee.count({ where }),
    ]);
    return paged(
      rows.map((r) => this.view(a, r)),
      total,
      q,
    );
  }

  private async subtree(rootId: string): Promise<string[]> {
    const all = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
    const out = new Set<string>();
    const stack = [rootId];
    while (stack.length) {
      const id = stack.pop() as string;
      if (out.has(id)) continue;
      out.add(id);
      stack.push(...all.filter((u) => u.parentId === id).map((u) => u.id));
    }
    return [...out];
  }

  private async scopedEmployee(a: AuthContext, id: string) {
    return found(
      await this.db.employee.findFirst({
        where: { AND: [{ id }, employeeWhere(a.scope)] },
        include: {
          orgUnit: { select: { id: true, code: true, name: true } },
          person: true,
          assignments: {
            orderBy: { fromDate: 'desc' },
            include: { site: { select: { id: true, code: true, name: true } } },
          },
          periods: { orderBy: { startDate: 'desc' } },
          officer: { select: { id: true, person: { select: { fullName: true } } } },
        },
      }),
    );
  }

  /** `reveal=cccd` cần quyền xem dữ liệu nhạy cảm; mỗi lần xem ghi access_logs. */
  async get(a: AuthContext, id: string, revealCccd: boolean) {
    const e = await this.scopedEmployee(a, id);
    const base = this.view(a, e);
    const sens = this.sensitive(a);
    let cccd: string | undefined;
    if (revealCccd) {
      if (!this.sensitive(a)) throw new ForbiddenException('Không có quyền xem CCCD đầy đủ');
      cccd = decryptField(e.person.cccdEnc, loadEncryptionKey());
      await this.audit.logAccess(a.user.id, 'employee', id, 'cccd');
    }
    return {
      ...base,
      cccd,
      hometown: e.person.hometown,
      education: e.person.education,
      cccdIssuedAt: fromDate(e.person.cccdIssuedAt),
      cccdIssuedPlace: e.person.cccdIssuedPlace,
      // Địa chỉ thường trú là dữ liệu nhạy cảm: chỉ trả cho người có quyền.
      permanentAddress:
        sens && e.person.permanentAddressEnc
          ? decryptField(e.person.permanentAddressEnc, loadEncryptionKey())
          : null,
      heightCm: e.person.heightCm,
      weightKg: e.person.weightKg == null ? null : Number(e.person.weightKg),
      previousAddress:
        sens && e.person.previousAddressEnc
          ? decryptField(e.person.previousAddressEnc, loadEncryptionKey())
          : null,
      relativePhone: e.person.relativePhone,
      company: e.company,
      // Dữ liệu cũ có mã NV trùng số CCCD nên che như mã CCCD.
      staffNo: e.staffNo && !sens ? maskCode(e.staffNo) : e.staffNo,
      officer: e.officer ? { id: e.officer.id, fullName: e.officer.person.fullName } : null,
      // Số sổ BHXH thường chính là số định danh: chỉ trả cho người có quyền.
      socialInsuranceNo: sens ? e.socialInsuranceNo : null,
      socialInsuranceFrom: e.socialInsuranceFrom,
      insuranceNote: e.insuranceNote,
      dossier: e.dossier as Dossier | null,
      healthCheckedAt: fromDate(e.person.healthCheckedAt),
      // Tình trạng sức khỏe là dữ liệu nhạy cảm: chỉ trả cho người có quyền.
      healthNote:
        sens && e.person.healthNoteEnc ? decryptField(e.person.healthNoteEnc, loadEncryptionKey()) : null,
      onboardingNote: e.onboardingNote,
      hasPhoto: Boolean(e.person.photoKey),
      periods: e.periods.map((p) => ({
        id: p.id,
        startDate: fromDate(p.startDate),
        endDate: fromDate(p.endDate),
        endReason: p.endReason,
      })),
    };
  }

  async create(a: AuthContext, input: CreateEmployee, ip?: string) {
    if (!a.scope.unitIds.has(input.orgUnitId))
      throw new ForbiddenException('Chi nhánh ngoài phạm vi quản lý');
    const key = loadEncryptionKey();
    const cccdHash = hashIdentifier(input.cccd, key);
    const existing = await this.db.person.findUnique({
      where: { cccdHash },
      include: { employees: { select: { id: true, status: true } } },
    });
    if (existing?.employees.some((e) => ['active', 'suspended', 'standby', 'pending'].includes(e.status))) {
      throw new ConflictException('CCCD này đang là nhân viên đang làm việc');
    }
    const row = await this.db.$transaction(async (tx) => {
      const person =
        existing ??
        (await tx.person.create({
          data: {
            cccdEnc: encryptField(input.cccd, key),
            cccdHash,
            cccdLast4: input.cccd.slice(-4),
            fullName: input.fullName,
            dob: input.dob ? toDate(input.dob) : null,
            gender: input.gender ?? null,
            phone: input.phone ?? null,
            hometown: input.hometown ?? null,
          },
        }));
      const emp = await tx.employee.create({
        data: {
          personId: person.id,
          code: input.cccd,
          orgUnitId: input.orgUnitId,
          title: input.title ?? null,
          kind: input.kind ?? 'official',
          division: input.division ?? 'guard',
          status: input.onboarding ? 'pending' : 'active',
          qrToken: randomBytes(24).toString('base64url'),
        },
      });
      await tx.employmentPeriod.create({ data: { employeeId: emp.id, startDate: toDate(input.startDate) } });
      return emp;
    });
    // Không ghi CCCD vào nhật ký.
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.create',
      entity: 'employee',
      entityId: row.id,
      after: { orgUnitId: input.orgUnitId, kind: row.kind, startDate: input.startDate },
      ip,
    });
    return this.get(a, row.id, false);
  }

  async update(
    a: AuthContext,
    id: string,
    input: {
      fullName?: string;
      title?: string | null;
      kind?: 'official' | 'probation' | 'seasonal';
      division?: 'guard' | 'office';
      status?: 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby';
      orgUnitId?: string;
      shiftRule?: 'any' | 'prefer' | 'only';
      preferredShiftId?: string | null;
    } & PersonPatch &
      EmploymentPatch,
    ip?: string,
  ) {
    const before = await this.scopedEmployee(a, id);
    const {
      phone,
      dob,
      education,
      cccdIssuedAt,
      cccdIssuedPlace,
      permanentAddress,
      heightCm,
      weightKg,
      healthNote,
      healthCheckedAt,
      fullName,
      gender,
      hometown,
      previousAddress,
      relativePhone,
      officerId,
      dossier,
      socialInsuranceNo,
      ...emp
    } = input;
    if ((previousAddress !== undefined || socialInsuranceNo !== undefined) && !this.sensitive(a))
      throw new ForbiddenException('Không có quyền sửa địa chỉ cũ hoặc số sổ BHXH');
    if (officerId) await this.checkOfficer(a, officerId, [id]);
    if (healthNote !== undefined && !this.sensitive(a))
      throw new ForbiddenException('Không có quyền sửa tình trạng sức khỏe');
    if (emp.status && ['pending', 'rejected'].includes(before.status))
      throw new BadRequestException('Hồ sơ tiếp nhận: dùng duyệt hoặc từ chối');
    if (emp.status === 'active' && ['resigned', 'abandoned'].includes(before.status))
      throw new BadRequestException('Nhân viên đã nghỉ việc; tạo lại hồ sơ khi quay lại');
    if (permanentAddress !== undefined && !this.sensitive(a))
      throw new ForbiddenException('Không có quyền sửa địa chỉ thường trú');
    if (input.orgUnitId && input.orgUnitId !== before.orgUnitId && !a.scope.unitIds.has(input.orgUnitId)) {
      throw new ForbiddenException('Chi nhánh mới ngoài phạm vi quản lý');
    }
    const rule = input.shiftRule ?? before.shiftRule;
    const shiftId = input.preferredShiftId === undefined ? before.preferredShiftId : input.preferredShiftId;
    if (rule !== 'any' && !shiftId) throw new BadRequestException('Chọn ca ưu tiên/ca theo hợp đồng');
    if (shiftId && !(await this.db.shiftTemplate.count({ where: { id: shiftId } })))
      throw new BadRequestException('Mẫu ca không tồn tại');
    const leaving = input.status === 'resigned' || input.status === 'abandoned';
    const today = this.today(a);
    await this.db.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id },
        data: {
          title: emp.title,
          kind: emp.kind,
          division: emp.division,
          status: emp.status,
          orgUnitId: emp.orgUnitId,
          company: emp.company,
          staffNo: emp.staffNo,
          officerId,
          socialInsuranceNo,
          socialInsuranceFrom: emp.socialInsuranceFrom,
          insuranceNote: emp.insuranceNote,
          dossier: dossier === undefined ? undefined : (dossier ?? Prisma.DbNull),
          shiftRule: emp.shiftRule,
          preferredShiftId: rule === 'any' ? null : shiftId,
          // nghỉ việc: thẻ QR cũ vô hiệu
          ...(leaving ? { qrToken: randomBytes(24).toString('base64url') } : {}),
        },
      });
      const person = {
        fullName,
        gender,
        hometown,
        relativePhone,
        previousAddressEnc:
          previousAddress === undefined
            ? undefined
            : previousAddress
              ? encryptField(previousAddress, loadEncryptionKey())
              : null,
        phone,
        education,
        cccdIssuedPlace,
        dob: dob === undefined ? undefined : dob === null ? null : toDate(dob),
        cccdIssuedAt:
          cccdIssuedAt === undefined ? undefined : cccdIssuedAt === null ? null : toDate(cccdIssuedAt),
        heightCm,
        weightKg,
        healthCheckedAt:
          healthCheckedAt === undefined
            ? undefined
            : healthCheckedAt === null
              ? null
              : toDate(healthCheckedAt),
        healthNoteEnc:
          healthNote === undefined
            ? undefined
            : healthNote
              ? encryptField(healthNote, loadEncryptionKey())
              : null,
        permanentAddressEnc:
          permanentAddress === undefined
            ? undefined
            : permanentAddress
              ? encryptField(permanentAddress, loadEncryptionKey())
              : null,
      };
      if (Object.values(person).some((v) => v !== undefined))
        await tx.person.update({ where: { id: before.personId }, data: person });
      if (leaving && before.status !== input.status) {
        await tx.assignment.updateMany({
          where: { employeeId: id, OR: [{ toDate: null }, { toDate: { gt: today } }] },
          data: { toDate: today },
        });
        await tx.employmentPeriod.updateMany({
          where: { employeeId: id, endDate: null },
          data: { endDate: today, endReason: input.status === 'abandoned' ? 'abandoned' : 'resigned' },
        });
      }
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.update',
      entity: 'employee',
      entityId: id,
      before: {
        title: before.title,
        kind: before.kind,
        division: before.division,
        status: before.status,
        orgUnitId: before.orgUnitId,
        officerId: before.officerId,
      },
      // Địa chỉ không ghi nguyên văn vào nhật ký (dữ liệu nhạy cảm).
      after: {
        ...input,
        ...(permanentAddress !== undefined ? { permanentAddress: '[đã đổi]' } : {}),
        ...(healthNote !== undefined ? { healthNote: '[đã đổi]' } : {}),
        ...(previousAddress !== undefined ? { previousAddress: '[đã đổi]' } : {}),
        ...(socialInsuranceNo !== undefined ? { socialInsuranceNo: '[đã đổi]' } : {}),
      },
      ip,
    });
    return this.get(a, id, false);
  }

  /** Cán bộ phụ trách phải trong phạm vi, đang làm và không phải chính người được phụ trách. */
  private async checkOfficer(a: AuthContext, officerId: string, employeeIds: string[]) {
    if (employeeIds.includes(officerId))
      throw new BadRequestException('Không thể chọn chính người này làm cán bộ phụ trách');
    const officer = await this.scopedEmployee(a, officerId);
    if (officer.status !== 'active') throw new BadRequestException('Cán bộ phụ trách không còn đang làm');
  }

  /** Chuyển đơn vị / cán bộ phụ trách hàng loạt: tất cả trong phạm vi mới ghi, trong một lần. */
  async transfer(
    a: AuthContext,
    input: { ids: string[]; orgUnitId?: string; officerId?: string | null; division?: 'guard' | 'office' },
    ip?: string,
  ) {
    const ids = [...new Set(input.ids)];
    if (input.orgUnitId && !a.scope.unitIds.has(input.orgUnitId))
      throw new ForbiddenException('Chi nhánh mới ngoài phạm vi quản lý');
    if (input.officerId) await this.checkOfficer(a, input.officerId, ids);
    const rows = await this.db.employee.findMany({
      where: { AND: [{ id: { in: ids } }, employeeWhere(a.scope)] },
      select: { id: true, orgUnitId: true, officerId: true, division: true },
    });
    if (rows.length !== ids.length)
      throw new ForbiddenException('Có nhân sự không tồn tại hoặc ngoài phạm vi quản lý');
    await this.db.employee.updateMany({
      where: { id: { in: ids } },
      data: { orgUnitId: input.orgUnitId, officerId: input.officerId, division: input.division },
    });
    for (const row of rows) {
      await this.audit.append({
        actorUserId: a.user.id,
        action: 'employee.transfer',
        entity: 'employee',
        entityId: row.id,
        before: { orgUnitId: row.orgUnitId, officerId: row.officerId, division: row.division },
        after: {
          orgUnitId: input.orgUnitId ?? row.orgUnitId,
          officerId: input.officerId === undefined ? row.officerId : input.officerId,
          division: input.division ?? row.division,
        },
        ip,
      });
    }
    return { updated: ids.length };
  }

  // ---- Ảnh hồ sơ (in trong lệnh điều động) ------------------------------
  async setPhoto(a: AuthContext, id: string, key: string, ip?: string) {
    const e = await this.scopedEmployee(a, id);
    await this.db.person.update({ where: { id: e.personId }, data: { photoKey: key } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.photo',
      entity: 'employee',
      entityId: id,
      before: { photoKey: e.person.photoKey },
      after: { photoKey: key },
      ip,
    });
    return { hasPhoto: true };
  }

  /** Khóa ảnh hồ sơ của nhân viên trong phạm vi; null nếu chưa có. */
  async photoKey(a: AuthContext, id: string): Promise<string | null> {
    return (await this.scopedEmployee(a, id)).person.photoKey;
  }

  // ---- Biên chế tại mục tiêu -------------------------------------------
  async assign(
    a: AuthContext,
    employeeId: string,
    input: { siteId: string; postId?: string; fromDate: string; toDate?: string },
    ip?: string,
  ) {
    const emp = await this.scopedEmployee(a, employeeId);
    if (emp.status !== 'active') throw new BadRequestException('Nhân viên không ở trạng thái đang làm việc');
    found(
      await this.db.site.findFirst({
        where: { AND: [{ id: input.siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }),
      'Mục tiêu không tồn tại hoặc ngoài phạm vi',
    );
    if (
      input.postId &&
      !(await this.db.post.findFirst({
        where: { id: input.postId, siteId: input.siteId },
        select: { id: true },
      }))
    ) {
      throw new BadRequestException('Vị trí không thuộc mục tiêu này');
    }
    if (input.toDate && input.toDate < input.fromDate)
      throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    const from = toDate(input.fromDate);
    const to = input.toDate ? toDate(input.toDate) : null;
    // Một người chỉ có một biên chế cố định tại một thời điểm.
    const overlap = await this.db.assignment.findFirst({
      where: {
        employeeId,
        ...(to ? { fromDate: { lte: to } } : {}),
        OR: [{ toDate: null }, { toDate: { gte: from } }],
      },
    });
    if (overlap)
      throw new ConflictException('Nhân viên đã có biên chế trùng thời gian; kết thúc biên chế cũ trước');
    const row = await this.db.assignment.create({
      data: { employeeId, siteId: input.siteId, postId: input.postId ?? null, fromDate: from, toDate: to },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'assignment.create',
      entity: 'assignment',
      entityId: row.id,
      after: { employeeId, ...input },
      ip,
    });
    return row;
  }

  async endAssignment(a: AuthContext, id: string, toDateStr: string, ip?: string) {
    const as = found(
      await this.db.assignment.findFirst({
        where: { id, site: siteWhere(a.scope), employee: employeeWhere(a.scope) },
      }),
    );
    if (toDateStr < (fromDate(as.fromDate) as string))
      throw new BadRequestException('Ngày kết thúc trước ngày bắt đầu');
    const row = await this.db.assignment.update({ where: { id }, data: { toDate: toDate(toDateStr) } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'assignment.end',
      entity: 'assignment',
      entityId: id,
      before: { toDate: fromDate(as.toDate) },
      after: { toDate: toDateStr },
      ip,
    });
    return row;
  }

  // ---- Thẻ QR -----------------------------------------------------------
  /** Dữ liệu in thẻ QR cho nhiều nhân viên (trong phạm vi quyền). Mỗi lần xem ghi nhật ký truy cập. */
  async qrCards(a: AuthContext, ids: string[]) {
    const rows = await this.db.employee.findMany({
      where: { AND: [{ id: { in: ids } }, employeeWhere(a.scope)] },
      select: {
        id: true,
        code: true,
        status: true,
        qrToken: true,
        person: { select: { fullName: true } },
        orgUnit: { select: { name: true } },
      },
      orderBy: { code: 'asc' },
    });
    for (const r of rows) await this.audit.logAccess(a.user.id, 'employee', r.id, 'qr_token');
    return rows.map((e) => ({
      id: e.id,
      code: this.sensitive(a) ? e.code : maskCode(e.code),
      fullName: e.person.fullName,
      unit: e.orgUnit.name,
      status: e.status,
      qrToken: e.qrToken,
    }));
  }

  /** Đổi mã QR (mất thẻ, lộ thẻ): thẻ cũ vô hiệu ngay. */
  async rotateQr(a: AuthContext, id: string, ip?: string) {
    const e = await this.scopedEmployee(a, id);
    if (e.status !== 'active' && e.status !== 'suspended')
      throw new BadRequestException('Nhân viên đã nghỉ việc, không cấp lại thẻ');
    const qrToken = randomBytes(24).toString('base64url');
    await this.db.employee.update({ where: { id }, data: { qrToken } });
    // Không ghi token vào nhật ký, chỉ ghi sự kiện đổi mã.
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'employee.qr_rotate',
      entity: 'employee',
      entityId: id,
      ip,
    });
    return { id, qrToken };
  }
}
