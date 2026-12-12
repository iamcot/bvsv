import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  EXPIRY_MILESTONES,
  hasPermission,
  addMonths,
  certificateStatus,
  workDateOf,
  type CertificateStatus,
} from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { Clock } from '../common/clock.js';
import { found, fromDate, paged, skipTake, toDate, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { maskCode } from '../employees/employees.service.js';
import { employeeWhere } from '../scope/scope-where.js';

type Category = 'security' | 'fire' | 'first_aid' | 'other';
type Opt<T> = T | null | undefined;
export interface CertFields {
  number?: Opt<string>;
  issuedOn?: Opt<string>;
  expiresOn?: Opt<string>;
  issuer?: Opt<string>;
  note?: Opt<string>;
}
export interface CourseFields {
  title: string;
  typeId?: Opt<string>;
  orgUnitId?: Opt<string>;
  startsOn: string;
  endsOn?: Opt<string>;
  location?: Opt<string>;
  trainer?: Opt<string>;
  note?: Opt<string>;
  status?: 'planned' | 'done' | 'cancelled';
}

const certInclude = {
  type: { select: { id: true, code: true, name: true, category: true } },
  employee: {
    select: {
      id: true,
      code: true,
      orgUnit: { select: { id: true, name: true } },
      person: { select: { fullName: true } },
    },
  },
} as const;

const dayMs = 86_400_000;
const opt = <T>(v: Opt<T>) => (v === undefined ? undefined : v);
const date = (v: Opt<string>) => (v === undefined ? undefined : v === null ? null : toDate(v));

/** Chứng chỉ có hạn, khóa đào tạo và danh sách tham dự (D5). Chứng chỉ tính theo phạm vi quyền của nhân viên. */
@Injectable()
export class CertificatesService {
  constructor(
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}
  private get db() {
    return getPrisma();
  }
  private today() {
    return workDateOf(this.clock.now());
  }

  // ---- loại chứng chỉ ----
  listTypes() {
    return this.db.certificateType.findMany({ orderBy: [{ category: 'asc' }, { name: 'asc' }] });
  }
  async createType(
    a: AuthContext,
    b: { code: string; name: string; category: Category; validityMonths?: number | null },
    ip?: string,
  ) {
    const row = await uniq(
      this.db.certificateType.create({
        data: { code: b.code, name: b.name, category: b.category, validityMonths: b.validityMonths ?? null },
      }),
      'Mã loại chứng chỉ đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'certificate_type.create',
      entity: 'certificate_type',
      entityId: row.id,
      after: { code: row.code, name: row.name },
      ip,
    });
    return row;
  }
  async updateType(
    a: AuthContext,
    id: string,
    b: { name?: string; category?: Category; validityMonths?: number | null; isActive?: boolean },
    ip?: string,
  ) {
    found(await this.db.certificateType.findUnique({ where: { id } }), 'Không tìm thấy loại chứng chỉ');
    const row = await this.db.certificateType.update({ where: { id }, data: b });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'certificate_type.update',
      entity: 'certificate_type',
      entityId: id,
      after: b,
      ip,
    });
    return row;
  }

  // ---- chứng chỉ ----
  private view(
    r: {
      id: string;
      employeeId: string;
      typeId: string;
      number: string | null;
      issuedOn: Date | null;
      expiresOn: Date | null;
      issuer: string | null;
      note: string | null;
      courseId: string | null;
      type: { id: string; code: string; name: string; category: string };
      employee: {
        id: string;
        code: string;
        orgUnit: { id: string; name: string };
        person: { fullName: string };
      };
    },
    today: string,
    a: AuthContext,
  ) {
    const expiresOn = fromDate(r.expiresOn);
    const daysLeft = expiresOn
      ? Math.round((r.expiresOn!.getTime() - new Date(`${today}T00:00:00.000Z`).getTime()) / dayMs)
      : null;
    return {
      id: r.id,
      employeeId: r.employeeId,
      employeeCode: hasPermission(a.permissions, 'people.sensitive.read')
        ? r.employee.code
        : maskCode(r.employee.code),
      employeeName: r.employee.person.fullName,
      orgUnitId: r.employee.orgUnit.id,
      orgUnitName: r.employee.orgUnit.name,
      typeId: r.typeId,
      typeCode: r.type.code,
      typeName: r.type.name,
      category: r.type.category,
      number: r.number,
      issuedOn: fromDate(r.issuedOn),
      expiresOn,
      issuer: r.issuer,
      note: r.note,
      courseId: r.courseId,
      daysLeft,
      status: certificateStatus(expiresOn, today),
    };
  }

  private async scopedEmployee(a: AuthContext, employeeId: string) {
    return found(
      await this.db.employee.findFirst({ where: { AND: [{ id: employeeId }, employeeWhere(a.scope)] } }),
      'Không tìm thấy nhân viên',
    );
  }

  private async getScoped(a: AuthContext, id: string) {
    return found(
      await this.db.employeeCertificate.findFirst({
        where: { id, employee: employeeWhere(a.scope) },
        include: certInclude,
      }),
      'Không tìm thấy chứng chỉ',
    );
  }

  private checkDates(issuedOn?: Opt<string>, expiresOn?: Opt<string>) {
    if (issuedOn && expiresOn && expiresOn < issuedOn)
      throw new BadRequestException('Ngày hết hạn phải sau ngày cấp');
  }

  async list(
    a: AuthContext,
    q: {
      page: number;
      pageSize: number;
      q?: string;
      typeId?: string;
      employeeId?: string;
      status?: 'no_expiry' | 'valid' | 'expiring' | 'expired';
      withinDays?: number;
    },
  ) {
    const today = this.today();
    const t0 = toDate(today);
    const plus = (n: number) => new Date(t0.getTime() + n * dayMs);
    const horizon = EXPIRY_MILESTONES[0];
    const expiry =
      q.status === 'no_expiry'
        ? { expiresOn: null }
        : q.status === 'expired'
          ? { expiresOn: { lt: t0 } }
          : q.status === 'expiring'
            ? { expiresOn: { gte: t0, lte: plus(horizon) } }
            : q.status === 'valid'
              ? { expiresOn: { gt: plus(horizon) } }
              : q.withinDays !== undefined
                ? { expiresOn: { lte: plus(q.withinDays) } }
                : {};
    const where = {
      AND: [
        { employee: employeeWhere(a.scope) },
        q.typeId ? { typeId: q.typeId } : {},
        q.employeeId ? { employeeId: q.employeeId } : {},
        q.q
          ? {
              OR: [
                { employee: { person: { fullName: { contains: q.q } } } },
                { employee: { code: q.q } },
                { number: { contains: q.q } },
              ],
            }
          : {},
        expiry,
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.employeeCertificate.findMany({
        where,
        include: certInclude,
        // Sắp hết hạn trước; không thời hạn (NULL) xuống cuối.
        orderBy: [
          { expiresOn: { sort: 'asc', nulls: 'last' } },
          { employee: { person: { fullName: 'asc' } } },
        ],
        ...skipTake(q),
      }),
      this.db.employeeCertificate.count({ where }),
    ]);
    return paged(
      rows.map((r) => this.view(r, today, a)),
      total,
      q,
    );
  }

  /** Số chứng chỉ theo loại × tình trạng hạn, cho báo cáo chứng chỉ sắp hết hạn. */
  async summary(a: AuthContext) {
    const today = this.today();
    const rows = await this.db.employeeCertificate.findMany({
      where: { employee: { AND: [employeeWhere(a.scope), { status: 'active' }] } },
      select: { typeId: true, expiresOn: true, type: { select: { name: true, category: true } } },
    });
    const empty = (): Record<CertificateStatus, number> => ({
      no_expiry: 0,
      valid: 0,
      expiring_90: 0,
      expiring_60: 0,
      expiring_30: 0,
      expired: 0,
    });
    const byType = new Map<
      string,
      { typeId: string; typeName: string; category: string; counts: ReturnType<typeof empty> }
    >();
    const total = empty();
    for (const r of rows) {
      const s = certificateStatus(fromDate(r.expiresOn), today);
      const e = byType.get(r.typeId) ?? {
        typeId: r.typeId,
        typeName: r.type.name,
        category: r.type.category,
        counts: empty(),
      };
      e.counts[s]++;
      total[s]++;
      byType.set(r.typeId, e);
    }
    return {
      today,
      total,
      byType: [...byType.values()].sort((x, y) => x.typeName.localeCompare(y.typeName)),
    };
  }

  async create(a: AuthContext, b: CertFields & { employeeId: string; typeId: string }, ip?: string) {
    await this.scopedEmployee(a, b.employeeId);
    const type = found(
      await this.db.certificateType.findUnique({ where: { id: b.typeId } }),
      'Không tìm thấy loại chứng chỉ',
    );
    this.checkDates(b.issuedOn, b.expiresOn);
    // Có ngày cấp mà chưa có hạn thì gợi ý hạn theo thời hạn của loại.
    const expiresOn =
      b.expiresOn === undefined && b.issuedOn && type.validityMonths
        ? addMonths(b.issuedOn, type.validityMonths)
        : b.expiresOn;
    const row = await this.db.employeeCertificate.create({
      data: {
        employeeId: b.employeeId,
        typeId: b.typeId,
        number: b.number ?? null,
        issuedOn: date(b.issuedOn) ?? null,
        expiresOn: date(expiresOn) ?? null,
        issuer: b.issuer ?? null,
        note: b.note ?? null,
      },
      include: certInclude,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'certificate.create',
      entity: 'employee_certificate',
      entityId: row.id,
      after: { employeeId: row.employeeId, type: type.code, expiresOn: fromDate(row.expiresOn) },
      ip,
    });
    return this.view(row, this.today(), a);
  }

  async update(a: AuthContext, id: string, b: CertFields & { typeId?: string }, ip?: string) {
    const cur = await this.getScoped(a, id);
    if (b.typeId)
      found(
        await this.db.certificateType.findUnique({ where: { id: b.typeId } }),
        'Không tìm thấy loại chứng chỉ',
      );
    this.checkDates(
      b.issuedOn === undefined ? fromDate(cur.issuedOn) : b.issuedOn,
      b.expiresOn === undefined ? fromDate(cur.expiresOn) : b.expiresOn,
    );
    const row = await this.db.employeeCertificate.update({
      where: { id },
      data: {
        typeId: b.typeId,
        number: opt(b.number),
        issuedOn: date(b.issuedOn),
        expiresOn: date(b.expiresOn),
        issuer: opt(b.issuer),
        note: opt(b.note),
      },
      include: certInclude,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'certificate.update',
      entity: 'employee_certificate',
      entityId: id,
      before: { expiresOn: fromDate(cur.expiresOn), number: cur.number },
      after: { expiresOn: fromDate(row.expiresOn), number: row.number },
      ip,
    });
    return this.view(row, this.today(), a);
  }

  async remove(a: AuthContext, id: string, ip?: string) {
    const cur = await this.getScoped(a, id);
    await this.db.$transaction([
      this.db.trainingAttendee.updateMany({ where: { certificateId: id }, data: { certificateId: null } }),
      this.db.employeeCertificate.delete({ where: { id } }),
    ]);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'certificate.delete',
      entity: 'employee_certificate',
      entityId: id,
      before: { employeeId: cur.employeeId, type: cur.type.code, expiresOn: fromDate(cur.expiresOn) },
      ip,
    });
    return { ok: true };
  }

  // ---- khóa đào tạo ----
  private courseView(
    c: {
      id: string;
      title: string;
      typeId: string | null;
      orgUnitId: string | null;
      startsOn: Date;
      endsOn: Date | null;
      location: string | null;
      trainer: string | null;
      status: string;
      note: string | null;
      type: { name: string } | null;
      orgUnit: { name: string } | null;
      _count?: { attendees: number };
    },
    passed?: number,
  ) {
    return {
      id: c.id,
      title: c.title,
      typeId: c.typeId,
      typeName: c.type?.name ?? null,
      orgUnitId: c.orgUnitId,
      orgUnitName: c.orgUnit?.name ?? null,
      startsOn: fromDate(c.startsOn),
      endsOn: fromDate(c.endsOn),
      location: c.location,
      trainer: c.trainer,
      status: c.status,
      note: c.note,
      attendeeCount: c._count?.attendees ?? 0,
      passedCount: passed ?? 0,
    };
  }
  private readonly courseInclude = {
    type: { select: { name: true } },
    orgUnit: { select: { name: true } },
    _count: { select: { attendees: true } },
  } as const;

  async listCourses(q: {
    page: number;
    pageSize: number;
    status?: 'planned' | 'done' | 'cancelled';
    category?: 'security' | 'fire' | 'first_aid' | 'other';
    from?: string;
    to?: string;
  }) {
    const where = {
      AND: [
        q.status ? { status: q.status } : {},
        q.category ? { type: { category: q.category } } : {},
        q.from ? { startsOn: { gte: toDate(q.from) } } : {},
        q.to ? { startsOn: { lte: toDate(q.to) } } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.db.trainingCourse.findMany({
        where,
        include: this.courseInclude,
        orderBy: { startsOn: 'desc' },
        ...skipTake(q),
      }),
      this.db.trainingCourse.count({ where }),
    ]);
    const passed = await this.db.trainingAttendee.groupBy({
      by: ['courseId'],
      where: { courseId: { in: rows.map((r) => r.id) }, result: 'passed' },
      _count: { _all: true },
    });
    const pm = new Map(passed.map((p) => [p.courseId, p._count._all]));
    return paged(
      rows.map((r) => this.courseView(r, pm.get(r.id))),
      total,
      q,
    );
  }

  private async checkCourseRefs(b: Partial<CourseFields>) {
    if (b.typeId)
      found(
        await this.db.certificateType.findUnique({ where: { id: b.typeId } }),
        'Không tìm thấy loại chứng chỉ',
      );
    if (b.orgUnitId)
      found(await this.db.orgUnit.findUnique({ where: { id: b.orgUnitId } }), 'Không tìm thấy đơn vị');
    if (b.startsOn && b.endsOn && b.endsOn < b.startsOn)
      throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
  }

  async createCourse(a: AuthContext, b: CourseFields, ip?: string) {
    await this.checkCourseRefs(b);
    const row = await this.db.trainingCourse.create({
      data: {
        title: b.title,
        typeId: b.typeId ?? null,
        orgUnitId: b.orgUnitId ?? null,
        startsOn: toDate(b.startsOn),
        endsOn: date(b.endsOn) ?? null,
        location: b.location ?? null,
        trainer: b.trainer ?? null,
        note: b.note ?? null,
        createdBy: a.user.id,
      },
      include: this.courseInclude,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'training_course.create',
      entity: 'training_course',
      entityId: row.id,
      after: { title: row.title, startsOn: b.startsOn },
      ip,
    });
    return this.courseView(row);
  }

  async updateCourse(a: AuthContext, id: string, b: Partial<CourseFields>, ip?: string) {
    const cur = found(
      await this.db.trainingCourse.findUnique({ where: { id } }),
      'Không tìm thấy khóa đào tạo',
    );
    await this.checkCourseRefs({
      ...b,
      startsOn: b.startsOn ?? fromDate(cur.startsOn) ?? undefined,
      endsOn: b.endsOn === undefined ? fromDate(cur.endsOn) : b.endsOn,
    });
    const row = await this.db.trainingCourse.update({
      where: { id },
      data: {
        title: b.title,
        typeId: opt(b.typeId),
        orgUnitId: opt(b.orgUnitId),
        startsOn: b.startsOn ? toDate(b.startsOn) : undefined,
        endsOn: date(b.endsOn),
        location: opt(b.location),
        trainer: opt(b.trainer),
        note: opt(b.note),
        status: b.status,
      },
      include: this.courseInclude,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'training_course.update',
      entity: 'training_course',
      entityId: id,
      before: { status: cur.status },
      after: b as Record<string, unknown>,
      ip,
    });
    return this.courseView(row);
  }

  async getCourse(a: AuthContext, id: string) {
    const c = found(
      await this.db.trainingCourse.findUnique({ where: { id }, include: this.courseInclude }),
      'Không tìm thấy khóa đào tạo',
    );
    // Người dự khóa chỉ hiện trong phạm vi quyền của người xem.
    const attendees = await this.db.trainingAttendee.findMany({
      where: { courseId: id, employee: employeeWhere(a.scope) },
      include: {
        employee: {
          select: {
            id: true,
            code: true,
            orgUnit: { select: { name: true } },
            person: { select: { fullName: true } },
          },
        },
        certificate: { select: { id: true, expiresOn: true, number: true } },
      },
      orderBy: { employee: { person: { fullName: 'asc' } } },
    });
    return {
      ...this.courseView(c, attendees.filter((x) => x.result === 'passed').length),
      attendees: attendees.map((x) => ({
        employeeId: x.employeeId,
        employeeCode: hasPermission(a.permissions, 'people.sensitive.read')
          ? x.employee.code
          : maskCode(x.employee.code),
        employeeName: x.employee.person.fullName,
        orgUnitName: x.employee.orgUnit.name,
        result: x.result,
        score: x.score === null ? null : Number(x.score),
        note: x.note,
        certificateId: x.certificateId,
        certificateExpiresOn: fromDate(x.certificate?.expiresOn ?? null),
      })),
    };
  }

  async addAttendees(a: AuthContext, id: string, employeeIds: string[], ip?: string) {
    const course = found(
      await this.db.trainingCourse.findUnique({ where: { id } }),
      'Không tìm thấy khóa đào tạo',
    );
    if (course.status === 'cancelled') throw new ConflictException('Khóa đào tạo đã hủy');
    const ids = [...new Set(employeeIds)];
    const ok = await this.db.employee.findMany({
      where: { AND: [{ id: { in: ids } }, employeeWhere(a.scope)] },
      select: { id: true },
    });
    if (ok.length !== ids.length) found(null, 'Không tìm thấy nhân viên');
    const res = await this.db.trainingAttendee.createMany({
      data: ids.map((employeeId) => ({ courseId: id, employeeId })),
      skipDuplicates: true,
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'training_course.attendees_add',
      entity: 'training_course',
      entityId: id,
      after: { added: res.count },
      ip,
    });
    return this.getCourse(a, id);
  }

  async removeAttendee(a: AuthContext, id: string, employeeId: string, ip?: string) {
    await this.scopedEmployee(a, employeeId);
    const att = found(
      await this.db.trainingAttendee.findUnique({
        where: { courseId_employeeId: { courseId: id, employeeId } },
      }),
      'Không tìm thấy người dự khóa',
    );
    if (att.certificateId)
      throw new ConflictException('Đã cấp chứng chỉ cho người này, hãy xóa chứng chỉ trước');
    await this.db.trainingAttendee.delete({ where: { id: att.id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'training_course.attendee_remove',
      entity: 'training_course',
      entityId: id,
      after: { employeeId },
      ip,
    });
    return this.getCourse(a, id);
  }

  /**
   * Ghi kết quả. Đạt khóa có gắn loại chứng chỉ thì cấp (hoặc cập nhật) chứng chỉ: ngày cấp mặc định là ngày kết thúc
   * khóa, hạn theo `validityMonths` của loại. Đổi sang kết quả khác đạt thì chứng chỉ đã cấp được giữ nguyên để người
   * có quyền xóa tay, tránh mất hồ sơ ngoài ý muốn.
   */
  async updateAttendee(
    a: AuthContext,
    id: string,
    employeeId: string,
    b: {
      result?: 'registered' | 'passed' | 'failed' | 'absent';
      score?: number | null;
      note?: string | null;
      number?: string | null;
      issuedOn?: string;
      expiresOn?: string | null;
    },
    ip?: string,
  ) {
    await this.scopedEmployee(a, employeeId);
    const course = found(
      await this.db.trainingCourse.findUnique({ where: { id }, include: { type: true } }),
      'Không tìm thấy khóa đào tạo',
    );
    if (course.status === 'cancelled') throw new ConflictException('Khóa đào tạo đã hủy');
    const att = found(
      await this.db.trainingAttendee.findUnique({
        where: { courseId_employeeId: { courseId: id, employeeId } },
      }),
      'Không tìm thấy người dự khóa',
    );
    this.checkDates(b.issuedOn, b.expiresOn);
    let certificateId = att.certificateId;
    if (b.result === 'passed' && course.type) {
      const issuedOn = b.issuedOn ?? fromDate(course.endsOn) ?? (fromDate(course.startsOn) as string);
      const expiresOn =
        b.expiresOn !== undefined
          ? b.expiresOn
          : course.type.validityMonths
            ? addMonths(issuedOn, course.type.validityMonths)
            : null;
      this.checkDates(issuedOn, expiresOn);
      if (certificateId) {
        await this.db.employeeCertificate.update({
          where: { id: certificateId },
          data: { issuedOn: toDate(issuedOn), expiresOn: date(expiresOn), number: opt(b.number) },
        });
      } else {
        const cert = await this.db.employeeCertificate.create({
          data: {
            employeeId,
            typeId: course.type.id,
            number: b.number ?? null,
            issuedOn: toDate(issuedOn),
            expiresOn: date(expiresOn) ?? null,
            issuer: course.trainer ?? course.title,
            courseId: id,
          },
        });
        certificateId = cert.id;
      }
    }
    await this.db.trainingAttendee.update({
      where: { id: att.id },
      data: { result: b.result, score: b.score, note: opt(b.note), certificateId },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'training_course.attendee_result',
      entity: 'training_course',
      entityId: id,
      after: { employeeId, result: b.result ?? att.result, certificateId },
      ip,
    });
    return this.getCourse(a, id);
  }
}
