import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { accountsOfEmployees, notifyEvent } from '@bvsv/core';
import { coverageBySite, workDateOf, type CoverageMap } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { employeeWhere, siteWhere } from '../scope/scope-where.js';
import { approvedLeaveDays, leaveAbsenceByCode } from '../requests/schedule.js';
import { autofill, type Candidate, type ShiftNeed } from './autofill.js';
import {
  buildMonthWorkbook,
  daysOfMonth,
  parseMonthWorkbook,
  type MonthSheetRow,
  type ParseIssue,
} from './roster-month.js';

const MAX_RANGE_DAYS = 62;
const dayMs = 24 * 3600 * 1000;

export interface RosterEntryInput {
  workDate: string;
  siteId: string;
  postId?: string;
  shiftTemplateId: string;
  employeeId: string;
}

@Injectable()
export class RosterService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  async list(a: AuthContext, q: { from: string; to: string; siteId?: string; employeeId?: string }) {
    const span = (toDate(q.to).getTime() - toDate(q.from).getTime()) / dayMs;
    if (span < 0 || span > MAX_RANGE_DAYS)
      throw new BadRequestException(`Khoảng ngày tối đa ${MAX_RANGE_DAYS} ngày`);
    if (q.siteId && !a.scope.siteIds.has(q.siteId)) return [];
    const rows = await this.db.rosterEntry.findMany({
      where: {
        AND: [
          { site: siteWhere(a.scope) },
          { workDate: { gte: toDate(q.from), lte: toDate(q.to) } },
          q.siteId ? { siteId: q.siteId } : {},
          q.employeeId ? { employeeId: q.employeeId } : {},
        ],
      },
      orderBy: [{ workDate: 'asc' }, { shiftTemplateId: 'asc' }],
      include: {
        employee: { select: { id: true, person: { select: { fullName: true } } } },
        shiftTemplate: { select: { id: true, code: true, name: true, startTime: true, endTime: true } },
        post: { select: { id: true, name: true } },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      workDate: fromDate(r.workDate),
      siteId: r.siteId,
      post: r.post,
      shift: r.shiftTemplate,
      employee: { id: r.employee.id, fullName: r.employee.person.fullName },
      source: r.source,
      status: r.status,
      absence: r.absence,
      absenceNote: r.absenceNote,
    }));
  }

  /**
   * Độ phủ định biên theo mục tiêu × ngày × ca (mọi vị trí cộng dồn) cho một trang mục tiêu trong phạm vi quyền.
   * Là số cần theo định biên và số người đã xếp, để màn "Theo mục tiêu" của Lịch trực tô màu thiếu/đủ/thừa.
   */
  async coverage(
    a: AuthContext,
    q: { from: string; to: string; q?: string; page: number; pageSize: number },
  ): Promise<{ items: { id: string; code: string; name: string }[]; total: number; coverage: CoverageMap }> {
    const span = (toDate(q.to).getTime() - toDate(q.from).getTime()) / dayMs;
    if (span < 0 || span > MAX_RANGE_DAYS)
      throw new BadRequestException(`Khoảng ngày tối đa ${MAX_RANGE_DAYS} ngày`);
    const where = {
      AND: [
        siteWhere(a.scope),
        { isActive: true },
        q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {},
      ],
    };
    const [total, items] = await Promise.all([
      this.db.site.count({ where }),
      this.db.site.findMany({
        where,
        orderBy: { name: 'asc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: { id: true, code: true, name: true },
      }),
    ]);
    const ids = items.map((s) => s.id);
    if (!ids.length) return { items, total, coverage: {} };
    const days = Array.from({ length: span + 1 }, (_, i) =>
      fromDate(new Date(toDate(q.from).getTime() + i * dayMs)),
    ) as string[];
    const [reqRows, counts] = await Promise.all([
      this.db.postRequirement.findMany({
        where: {
          post: { siteId: { in: ids } },
          // Chỉ định biên sinh từ hợp đồng mới có số người cần để xếp lịch.
          contractLineId: { not: null },
          fromDate: { lte: toDate(q.to) },
          OR: [{ toDate: null }, { toDate: { gte: toDate(q.from) } }],
        },
        select: {
          id: true,
          postId: true,
          shiftTemplateId: true,
          weekdays: true,
          headcount: true,
          fromDate: true,
          toDate: true,
          post: { select: { siteId: true } },
        },
      }),
      this.db.rosterEntry.groupBy({
        by: ['siteId', 'workDate', 'shiftTemplateId'],
        where: {
          siteId: { in: ids },
          workDate: { gte: toDate(q.from), lte: toDate(q.to) },
          status: { not: 'cancelled' },
        },
        _count: { _all: true },
      }),
    ]);
    const coverage = coverageBySite(
      reqRows.map((r) => ({
        id: r.id,
        postId: r.postId,
        siteId: r.post.siteId,
        shiftTemplateId: r.shiftTemplateId,
        weekdays: r.weekdays as number[],
        headcount: r.headcount,
        fromDate: fromDate(r.fromDate) as string,
        toDate: fromDate(r.toDate),
      })),
      counts.map((c) => ({
        siteId: c.siteId,
        workDate: fromDate(c.workDate) as string,
        shiftTemplateId: c.shiftTemplateId,
        n: c._count._all,
      })),
      days,
    );
    return { items, total, coverage };
  }

  /**
   * Xếp ca nhiều dòng trong một transaction (hoặc cả lô thành công, hoặc không dòng nào).
   * Chỉ xếp từ hôm nay trở đi (giờ VN): ca đã qua đi theo đường chấm công/giải trình, không xếp lại.
   */
  async create(a: AuthContext, entries: RosterEntryInput[], ip?: string) {
    const today = workDateOf(a.scope.at);
    for (const e of entries) {
      if (e.workDate < today) throw new BadRequestException(`Không xếp ca cho ngày đã qua (${e.workDate})`);
      if (!a.scope.siteIds.has(e.siteId))
        throw new BadRequestException('Mục tiêu không tồn tại hoặc ngoài phạm vi');
    }
    const empIds = [...new Set(entries.map((e) => e.employeeId))];
    const visible = await this.db.employee.findMany({
      where: { AND: [{ id: { in: empIds } }, employeeWhere(a.scope)] },
      select: { id: true, status: true },
    });
    const ok = new Map(visible.map((v) => [v.id, v.status]));
    for (const id of empIds) {
      if (!ok.has(id)) throw new BadRequestException('Nhân viên không tồn tại hoặc ngoài phạm vi');
      if (ok.get(id) !== 'active')
        throw new BadRequestException('Nhân viên không ở trạng thái đang làm việc');
    }
    const shiftIds = [...new Set(entries.map((e) => e.shiftTemplateId))];
    const shifts = await this.db.shiftTemplate.count({ where: { id: { in: shiftIds }, isActive: true } });
    if (shifts !== shiftIds.length) throw new BadRequestException('Mẫu ca không tồn tại hoặc đã tắt');
    for (const e of entries) {
      if (
        e.postId &&
        !(await this.db.post.findFirst({ where: { id: e.postId, siteId: e.siteId }, select: { id: true } }))
      ) {
        throw new BadRequestException('Vị trí không thuộc mục tiêu');
      }
    }

    // Ngày đã duyệt nghỉ phép: vẫn xếp (để định biên thấy thiếu) nhưng đánh dấu nghỉ có phép ngay.
    const dates = entries.map((e) => e.workDate).sort();
    const leave = await approvedLeaveDays(
      this.db,
      empIds,
      toDate(dates[0] as string),
      toDate(dates[dates.length - 1] as string),
    );
    const absenceOf = await leaveAbsenceByCode(this.db, [
      ...new Set([...leave.values()].flatMap((m) => [...m.values()])),
    ]);
    const ids = await this.db.$transaction(async (tx) => {
      const out: string[] = [];
      for (const e of entries) {
        const onLeave = leave.get(e.employeeId)?.get(e.workDate);
        const leaveData = onLeave
          ? {
              absence: absenceOf.get(onLeave) ?? ('leave' as const),
              absenceNote: `Nghỉ theo đơn ${onLeave}`,
              absenceBy: a.user.id,
              absenceAt: a.scope.at,
            }
          : {};
        const key = {
          employeeId: e.employeeId,
          workDate: toDate(e.workDate),
          shiftTemplateId: e.shiftTemplateId,
        };
        const existing = await tx.rosterEntry.findUnique({
          where: { employeeId_workDate_shiftTemplateId: key },
        });
        if (existing && existing.status === 'planned') {
          if (existing.siteId === e.siteId && (existing.postId ?? null) === (e.postId ?? null)) {
            out.push(existing.id); // đã có đúng như vậy: idempotent
            continue;
          }
          throw new ConflictException(`Nhân viên đã được xếp ca này ngày ${e.workDate} ở nơi khác`);
        }
        const row = existing
          ? await tx.rosterEntry.update({
              where: { id: existing.id },
              data: {
                status: 'planned',
                siteId: e.siteId,
                postId: e.postId ?? null,
                source: 'plan',
                absence: null,
                absenceNote: null,
                absenceBy: null,
                absenceAt: null,
                ...leaveData,
              },
            })
          : await tx.rosterEntry.create({
              data: { ...key, siteId: e.siteId, postId: e.postId ?? null, source: 'plan', ...leaveData },
            });
        out.push(row.id);
      }
      return out;
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.create',
      entity: 'roster_entry',
      entityId: ids[0] ?? '-',
      after: { count: ids.length, entries },
      ip,
    });
    await this.notifyRosterUpdated(a, entries);
    return { ids };
  }

  async cancel(a: AuthContext, id: string, ip?: string) {
    const row = found(await this.db.rosterEntry.findFirst({ where: { id, site: siteWhere(a.scope) } }));
    if (fromDate(row.workDate)! < workDateOf(a.scope.at))
      throw new BadRequestException('Không hủy ca đã qua');
    if (await this.db.attendanceEvent.count({ where: { rosterEntryId: id } })) {
      throw new ConflictException('Ca đã có lượt chấm, không hủy được; dùng đơn giải trình');
    }
    await this.db.rosterEntry.update({ where: { id }, data: { status: 'cancelled' } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.cancel',
      entity: 'roster_entry',
      entityId: id,
      before: { status: row.status },
      after: { status: 'cancelled' },
      ip,
    });
    await this.notifyRosterUpdated(a, [
      { siteId: row.siteId, employeeId: row.employeeId, workDate: fromDate(row.workDate) as string },
    ]);
  }

  /** Báo chính nhân viên khi lịch ca của họ thay đổi (gộp theo mục tiêu). Không báo cán bộ/quản lý: chủ dự án đã tắt (13/12/2026). */
  private async notifyRosterUpdated(
    a: AuthContext,
    entries: { siteId: string; employeeId: string; workDate: string }[],
  ): Promise<void> {
    try {
      const bySite = new Map<string, typeof entries>();
      for (const e of entries) bySite.set(e.siteId, [...(bySite.get(e.siteId) ?? []), e]);
      for (const [siteId, list] of bySite) {
        const dates = list.map((e) => e.workDate).sort();
        await notifyEvent(
          this.db,
          [
            accountsOfEmployees(
              this.db,
              list.map((e) => e.employeeId),
            ),
          ],
          a.user.id,
          {
            event: 'roster_updated',
            siteId,
            count: list.length,
            workDate: dates[0],
            toDate: dates[dates.length - 1],
            actorName: a.user.fullName,
          },
        );
      }
    } catch {
      /* best effort */
    }
  }

  private async monthSite(a: AuthContext, siteId: string) {
    if (!a.scope.siteIds.has(siteId)) found(null, 'Không tìm thấy mục tiêu');
    return found(await this.db.site.findUnique({ where: { id: siteId }, select: { id: true, name: true } }));
  }

  /** Xuất lịch ca tháng của một mục tiêu: nhân viên × ngày, mỗi ô là mã ca. Dùng làm mẫu để nhập lại. */
  async exportMonth(a: AuthContext, siteId: string, month: string) {
    const site = await this.monthSite(a, siteId);
    const days = daysOfMonth(month);
    const first = toDate(days[0] as string);
    const last = toDate(days[days.length - 1] as string);
    const [entries, assigned, shifts] = await Promise.all([
      this.db.rosterEntry.findMany({
        where: { siteId, status: 'planned', workDate: { gte: first, lte: last } },
        include: {
          employee: { select: { id: true, code: true, person: { select: { fullName: true } } } },
          shiftTemplate: { select: { code: true } },
        },
        orderBy: { shiftTemplate: { startTime: 'asc' } },
      }),
      this.db.employee.findMany({
        where: {
          AND: [
            employeeWhere(a.scope),
            { status: 'active' },
            {
              assignments: {
                some: { siteId, fromDate: { lte: last }, OR: [{ toDate: null }, { toDate: { gte: first } }] },
              },
            },
          ],
        },
        select: { id: true, code: true, person: { select: { fullName: true } } },
      }),
      this.db.shiftTemplate.findMany({ where: { isActive: true }, orderBy: { startTime: 'asc' } }),
    ]);
    const rows = new Map<string, MonthSheetRow>();
    const row = (e: { id: string; code: string; person: { fullName: string } }) => {
      let r = rows.get(e.id);
      if (!r) rows.set(e.id, (r = { code: e.code, fullName: e.person.fullName, cells: {} }));
      return r;
    };
    for (const e of assigned) row(e);
    for (const en of entries) {
      const r = row(en.employee);
      const d = fromDate(en.workDate) as string;
      r.cells[d] = r.cells[d] ? `${r.cells[d]},${en.shiftTemplate.code}` : en.shiftTemplate.code;
    }
    const list = [...rows.values()].sort((x, y) => x.fullName.localeCompare(y.fullName, 'vi'));
    return buildMonthWorkbook({ siteName: site.name, month, rows: list, shifts });
  }

  /**
   * Nhập lịch ca tháng từ Excel cho một mục tiêu. File là nguồn đúng cho các nhân viên có trong file, từ hôm nay trở đi:
   * ô có ca mà chưa xếp thì thêm, ô trống mà đang xếp thì hủy (nếu chưa có lượt chấm). Ngày đã qua bỏ qua.
   * `commit=false` chỉ xem trước. Có lỗi thì không ghi gì.
   */
  async importMonth(
    a: AuthContext,
    siteId: string,
    month: string,
    file: Buffer,
    commit: boolean,
    ip?: string,
  ) {
    await this.monthSite(a, siteId);
    const today = workDateOf(a.scope.at);
    const parsed = await parseMonthWorkbook(file, month);
    const errors: ParseIssue[] = [...parsed.issues];
    const report = {
      month,
      siteId,
      employees: parsed.rows.length,
      toCreate: 0,
      toCancel: 0,
      unchanged: 0,
      ignoredPast: 0,
      errors,
      committed: false,
    };
    if (errors.length) return report;

    const codes = parsed.rows.map((r) => r.code);
    const emps = await this.db.employee.findMany({
      where: { AND: [{ code: { in: codes } }, employeeWhere(a.scope)] },
      select: { id: true, code: true, status: true },
    });
    const byCode = new Map(emps.map((e) => [e.code.toUpperCase(), e]));
    const shifts = await this.db.shiftTemplate.findMany({
      where: { isActive: true },
      select: { id: true, code: true },
    });
    const shiftByCode = new Map(shifts.map((s) => [s.code.toUpperCase(), s.id]));

    const seen = new Set<string>();
    const want = new Map<string, RosterEntryInput>(); // employeeId|date|shiftId
    const fileEmps: string[] = [];
    for (const r of parsed.rows) {
      const emp = byCode.get(r.code.toUpperCase());
      if (!emp) {
        errors.push({
          row: r.row,
          column: 'A',
          message: `Không tìm thấy nhân viên "${r.code}" trong phạm vi của bạn`,
        });
        continue;
      }
      if (seen.has(emp.id)) {
        errors.push({ row: r.row, column: 'A', message: `Mã nhân viên "${r.code}" xuất hiện nhiều dòng` });
        continue;
      }
      seen.add(emp.id);
      fileEmps.push(emp.id);
      for (const [date, codesOfDay] of r.cells) {
        for (const sc of codesOfDay) {
          const shiftId = shiftByCode.get(sc);
          if (!shiftId) {
            errors.push({
              row: r.row,
              message: `Ngày ${date}: mã ca "${sc}" không tồn tại hoặc đã ngừng dùng`,
            });
            continue;
          }
          if (date < today) {
            report.ignoredPast++;
            continue;
          }
          if (emp.status !== 'active') {
            errors.push({ row: r.row, message: `Nhân viên "${r.code}" không ở trạng thái đang làm việc` });
            break;
          }
          want.set(`${emp.id}|${date}|${shiftId}`, {
            workDate: date,
            siteId,
            shiftTemplateId: shiftId,
            employeeId: emp.id,
          });
        }
      }
    }

    const days = daysOfMonth(month);
    const range = { gte: toDate(days[0] as string), lte: toDate(days[days.length - 1] as string) };
    const existing = await this.db.rosterEntry.findMany({
      where: { employeeId: { in: fileEmps }, status: 'planned', workDate: range },
      include: { _count: { select: { events: true } } },
    });
    const have = new Map(
      existing.map((e) => [`${e.employeeId}|${fromDate(e.workDate)}|${e.shiftTemplateId}`, e]),
    );
    const toCreate: RosterEntryInput[] = [];
    for (const [key, e] of want) {
      const cur = have.get(key);
      if (!cur) toCreate.push(e);
      else if (cur.siteId !== siteId)
        errors.push({ row: 0, message: `Ngày ${e.workDate}: nhân viên đã được xếp ca này ở mục tiêu khác` });
      else report.unchanged++;
    }
    const toCancel = existing.filter(
      (e) =>
        e.siteId === siteId &&
        (fromDate(e.workDate) as string) >= today &&
        !want.has(`${e.employeeId}|${fromDate(e.workDate)}|${e.shiftTemplateId}`),
    );
    for (const e of toCancel) {
      if (e._count.events > 0)
        errors.push({
          row: 0,
          message: `Ngày ${fromDate(e.workDate)}: ca đã có lượt chấm, không hủy được (dùng đơn giải trình)`,
        });
    }
    report.toCreate = toCreate.length;
    report.toCancel = toCancel.length;
    if (!commit) return report;
    if (errors.length) throw new BadRequestException({ message: 'File còn lỗi, chưa ghi gì', report });

    if (toCreate.length) await this.create(a, toCreate, ip);
    for (const e of toCancel) await this.cancel(a, e.id, ip);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'roster.import',
      entity: 'site',
      entityId: siteId,
      after: { month, created: toCreate.length, cancelled: toCancel.length },
      ip,
    });
    report.committed = true;
    return report;
  }

  /**
   * Tạo lịch tháng này từ lịch 4 tuần trước (cùng thứ trong tuần: ngày d lấy từ d − 28 ngày) của một mục tiêu.
   * Chỉ thêm ca, không hủy ca đang có; bỏ qua ngày đã qua, nhân viên không còn đi làm/ngoài phạm vi,
   * ca trùng và ca đã xếp ở mục tiêu khác. `commit=false` chỉ xem trước.
   */
  async copyFromPrevious(a: AuthContext, siteId: string, month: string, commit: boolean, ip?: string) {
    await this.monthSite(a, siteId);
    const today = workDateOf(a.scope.at);
    const days = daysOfMonth(month).filter((d) => d >= today);
    const back = (d: string) => fromDate(new Date(toDate(d).getTime() - 28 * dayMs)) as string;
    const report = { month, toCreate: 0, unchanged: 0, skipped: 0, committed: false };
    if (!days.length) return report;
    const src = await this.db.rosterEntry.findMany({
      where: {
        siteId,
        status: 'planned',
        workDate: {
          gte: toDate(back(days[0] as string)),
          lte: toDate(back(days[days.length - 1] as string)),
        },
        employee: { AND: [employeeWhere(a.scope), { status: 'active' }] },
        shiftTemplate: { isActive: true },
      },
      select: { workDate: true, postId: true, shiftTemplateId: true, employeeId: true },
    });
    const wanted = new Map<string, RosterEntryInput>();
    const wantedDates = new Set(days);
    for (const e of src) {
      const d = fromDate(new Date(e.workDate.getTime() + 28 * dayMs)) as string;
      if (!wantedDates.has(d)) continue;
      wanted.set(`${e.employeeId}|${d}|${e.shiftTemplateId}`, {
        workDate: d,
        siteId,
        postId: e.postId ?? undefined,
        shiftTemplateId: e.shiftTemplateId,
        employeeId: e.employeeId,
      });
    }
    const have = await this.db.rosterEntry.findMany({
      where: {
        employeeId: { in: [...new Set([...wanted.values()].map((w) => w.employeeId))] },
        status: 'planned',
        workDate: { gte: toDate(days[0] as string), lte: toDate(days[days.length - 1] as string) },
      },
      select: { workDate: true, employeeId: true, shiftTemplateId: true },
    });
    const taken = new Set(have.map((h) => `${h.employeeId}|${fromDate(h.workDate)}|${h.shiftTemplateId}`));
    const toCreate: RosterEntryInput[] = [];
    for (const [key, e] of wanted) {
      if (taken.has(key)) report.unchanged++;
      else toCreate.push(e);
    }
    // Vị trí gác phải còn thuộc mục tiêu; nếu không thì xếp không gắn vị trí.
    const postIds = [...new Set(toCreate.flatMap((e) => (e.postId ? [e.postId] : [])))];
    const okPosts = new Set(
      (await this.db.post.findMany({ where: { id: { in: postIds }, siteId }, select: { id: true } })).map(
        (p) => p.id,
      ),
    );
    for (const e of toCreate) if (e.postId && !okPosts.has(e.postId)) delete e.postId;
    report.toCreate = toCreate.length;
    if (!commit || !toCreate.length) return report;
    await this.create(a, toCreate, ip);
    report.committed = true;
    return report;
  }

  /**
   * Bản nháp tự xếp ca tháng theo định biên của các vị trí gác (chưa ghi gì). Chỉ tính từ hôm nay trở đi,
   * trừ phần định biên đã được xếp. Nhân viên có ca theo hợp đồng (`only`) hoặc ưu tiên (`prefer`) được tôn trọng trước.
   */
  async autofillDraft(a: AuthContext, siteId: string, month: string) {
    await this.monthSite(a, siteId);
    const today = workDateOf(a.scope.at);
    const days = daysOfMonth(month).filter((d) => d >= today);
    const empty = {
      entries: [] as ReturnType<typeof autofill>['entries'],
      shortages: [] as Array<Record<string, unknown>>,
      employees: [] as Array<Record<string, unknown>>,
      noRequirements: false,
    };
    if (!days.length) return empty;
    const first = days[0] as string;
    const last = days[days.length - 1] as string;
    const range = { gte: toDate(first), lte: toDate(last) };

    const reqs = await this.db.postRequirement.findMany({
      where: {
        post: { siteId },
        fromDate: { lte: range.lte },
        OR: [{ toDate: null }, { toDate: { gte: range.gte } }],
        shiftTemplate: { isActive: true },
      },
      include: {
        post: { select: { id: true, name: true, sort: true } },
        shiftTemplate: { select: { id: true, code: true } },
      },
    });
    if (!reqs.length) return { ...empty, noRequirements: true };

    // Ca đã xếp tại mục tiêu: trừ vào định biên theo (vị trí, ca, ngày).
    const existing = await this.db.rosterEntry.findMany({
      where: { siteId, status: 'planned', workDate: range },
      select: { workDate: true, postId: true, shiftTemplateId: true },
    });
    const have = new Map<string, number>();
    const noPost = new Map<string, number>();
    for (const e of existing) {
      const d = fromDate(e.workDate) as string;
      const k = `${e.postId}|${e.shiftTemplateId}|${d}`;
      if (e.postId) have.set(k, (have.get(k) ?? 0) + 1);
      else noPost.set(`${e.shiftTemplateId}|${d}`, (noPost.get(`${e.shiftTemplateId}|${d}`) ?? 0) + 1);
    }
    const needs: ShiftNeed[] = [];
    const orderedReqs = [...reqs].sort(
      (x, y) => x.post.sort - y.post.sort || x.post.name.localeCompare(y.post.name, 'vi'),
    );
    for (const d of days) {
      const iso = ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1; // 1 = Thứ Hai ... 7 = Chủ nhật
      for (const r of orderedReqs) {
        const from = fromDate(r.fromDate) as string;
        const to = fromDate(r.toDate);
        const wd = Array.isArray(r.weekdays) ? (r.weekdays as number[]) : [];
        if (d < from || (to && d > to) || !wd.includes(iso)) continue;
        const k = `${r.postId}|${r.shiftTemplateId}|${d}`;
        let missing = r.headcount - (have.get(k) ?? 0);
        const np = `${r.shiftTemplateId}|${d}`;
        const free = noPost.get(np) ?? 0;
        if (free > 0 && missing > 0) {
          const use = Math.min(free, missing);
          missing -= use;
          noPost.set(np, free - use);
        }
        if (missing > 0) needs.push({ date: d, postId: r.postId, shiftId: r.shiftTemplateId, missing });
      }
    }

    const emps = await this.db.employee.findMany({
      where: {
        AND: [
          employeeWhere(a.scope),
          { status: 'active' },
          {
            assignments: {
              some: {
                siteId,
                fromDate: { lte: range.lte },
                OR: [{ toDate: null }, { toDate: { gte: range.gte } }],
              },
            },
          },
        ],
      },
      select: {
        id: true,
        code: true,
        shiftRule: true,
        preferredShiftId: true,
        person: { select: { fullName: true } },
        assignments: { where: { siteId }, select: { postId: true, fromDate: true, toDate: true } },
      },
    });
    const leave = await approvedLeaveDays(
      this.db,
      emps.map((e) => e.id),
      range.gte,
      range.lte,
    );
    const candidates: Candidate[] = emps.map((e) => ({
      id: e.id,
      rule: e.shiftRule,
      preferredShiftId: e.preferredShiftId,
      postId: e.assignments[0]?.postId ?? null,
      available: (d: string) =>
        !leave.get(e.id)?.has(d) &&
        e.assignments.some(
          (x) => (fromDate(x.fromDate) as string) <= d && (!x.toDate || (fromDate(x.toDate) as string) >= d),
        ),
    }));

    // Ngày đã có ca ở bất kỳ mục tiêu nào (kể cả 7 ngày trước đầu kỳ để đếm ngày liên tiếp).
    const histFrom = toDate(fromDate(new Date(range.gte.getTime() - 7 * dayMs)) as string);
    const busyRows = await this.db.rosterEntry.findMany({
      where: {
        employeeId: { in: emps.map((e) => e.id) },
        status: 'planned',
        workDate: { gte: histFrom, lte: range.lte },
      },
      select: { employeeId: true, workDate: true, shiftTemplateId: true },
      orderBy: { workDate: 'asc' },
    });
    const worked = new Map<string, Set<string>>();
    const lastShift = new Map<string, string>();
    for (const b of busyRows) {
      if (!worked.has(b.employeeId)) worked.set(b.employeeId, new Set());
      worked.get(b.employeeId)?.add(fromDate(b.workDate) as string);
      lastShift.set(b.employeeId, b.shiftTemplateId);
    }
    const out = autofill({ needs, candidates, worked, lastShift });
    const code = new Map(reqs.map((r) => [r.shiftTemplateId, r.shiftTemplate.code]));
    const postName = new Map(reqs.map((r) => [r.postId, r.post.name]));
    return {
      entries: out.entries,
      shortages: out.shortages.map((s) => ({
        ...s,
        postName: postName.get(s.postId) ?? '',
        shiftCode: code.get(s.shiftId) ?? '',
      })),
      employees: emps.map((e) => ({ id: e.id, code: e.code, fullName: e.person.fullName })),
      noRequirements: false,
    };
  }
}
