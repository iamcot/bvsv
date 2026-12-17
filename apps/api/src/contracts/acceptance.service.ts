import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { notify } from '@bvsv/core';
import {
  ACCEPTANCE_STATUS_LABEL,
  coverageMinutes,
  dayWindow,
  daysInMonth,
  lineAmountByHours,
  lineHours,
  requirementSpan,
  type AcceptanceStatusCode,
  type Interval,
  type ServiceScheduleCode,
} from '@bvsv/shared';
import { randomBytes } from 'node:crypto';
import { ReceivablesService } from './receivables.service.js';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere, siteWhere } from '../scope/scope-where.js';
import { sniffImage } from '../storage/image.js';
import { STORAGE, type Storage } from '../storage/storage.js';

const VN_OFFSET_MS = 7 * 3_600_000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export interface AcceptanceLineDetail {
  lineId: string;
  positionName: string;
  postName: string | null;
  shiftName: string | null;
  serviceName: string;
  quantity: number;
  unitPrice: number;
  hoursPerDay: number;
  schedule: ServiceScheduleCode;
  requiredFullMonth: number;
  requiredActive: number;
  actualHours: number;
  amount: number;
  /** Tính đủ giờ theo hợp đồng, không dựa vào công thực tế. */
  fullByContract?: boolean;
  warnings: string[];
}
/** Hàng của bảng giờ trên biên bản in: một nhân viên, giờ từng ngày (khóa `YYYY-MM-DD`). */
export interface AcceptanceRosterRow {
  name: string;
  total: number;
  hours: Record<string, number>;
}
export interface AcceptanceDetail {
  lines: AcceptanceLineDetail[];
  warnings: string[];
  roster?: AcceptanceRosterRow[];
}

type Computed = {
  requiredHours: number;
  actualHours: number;
  amount: number;
  vatPercent: number;
  vatAmount: number;
  total: number;
  unlockedDays: number;
  detail: AcceptanceDetail;
};

export const monthOf = (m: string): string => {
  if (!MONTH.test(m)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
  return m;
};

/**
 * Nghiệm thu theo giờ (C4): mỗi mục tiêu một tháng một biên bản. Giờ thực tế từ công đã khóa; công chưa khóa
 * chặn việc duyệt. Luồng: nháp → duyệt → xác nhận (có file bằng chứng đã ký) → chuyển kế toán. Biên bản đã duyệt không tính lại.
 */
@Injectable()
export class AcceptanceService {
  constructor(
    private readonly audit: AuditService,
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly receivables: ReceivablesService,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async contract(a: AuthContext, id: string) {
    return found(await this.db.contract.findFirst({ where: { AND: [{ id }, contractWhere(a.scope)] } }));
  }

  /** Tính biên bản (chưa ghi). Dòng hiệu lực trong tháng của mục tiêu; công đã khóa của đúng vị trí gác. */
  async compute(a: AuthContext, contractId: string, siteId: string, month: string): Promise<Computed> {
    monthOf(month);
    const c = await this.contract(a, contractId);
    if (c.status === 'draft' || c.status === 'cancelled')
      throw new ConflictException('Hợp đồng nháp hoặc đã hủy không nghiệm thu');
    if (
      !(await this.db.site.findFirst({
        where: { AND: [{ id: siteId }, siteWhere(a.scope)] },
        select: { id: true },
      }))
    )
      throw found(null);
    const end = fromDate(c.endDate) as string;
    const first = `${month}-01`;
    const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
    const lines = await this.db.contractLine.findMany({
      where: { contractId, siteId },
      orderBy: [{ fromDate: 'asc' }, { createdAt: 'asc' }],
      include: { serviceType: true },
    });
    const [posts, shifts] = await Promise.all([
      this.db.post.findMany({ where: { siteId }, select: { id: true, name: true } }),
      this.db.shiftTemplate.findMany(),
    ]);
    const postName = new Map(posts.map((p) => [p.id, p.name]));
    const shiftById = new Map(shifts.map((s) => [s.id, s]));
    const days = await this.db.attendanceDay.findMany({
      where: { siteId, workDate: { gte: toDate(first), lte: toDate(last) } },
      select: {
        workDate: true,
        inAt: true,
        outAt: true,
        status: true,
        lockedAt: true,
        employeeId: true,
        employee: { select: { person: { select: { fullName: true } } } },
        rosterEntry: { select: { postId: true } },
      },
    });
    const unlockedDays = days.filter((d) => !d.lockedAt).length;
    const incomplete = days.filter(
      (d) => d.lockedAt && (d.status === 'missing_in' || d.status === 'missing_out'),
    ).length;
    const warnings: string[] = [];
    if (unlockedDays)
      warnings.push(`Còn ${unlockedDays} ngày công của mục tiêu chưa khóa; phải khóa hết mới duyệt được`);
    if (incomplete) warnings.push(`${incomplete} ngày công thiếu giờ vào hoặc ra nên không được tính giờ`);

    const detail: AcceptanceLineDetail[] = [];
    for (const l of lines) {
      const span = requirementSpan(
        {
          fromDate: fromDate(l.fromDate) as string,
          toDate: fromDate(l.toDate),
          closedFrom: fromDate(l.closedFrom),
        },
        end,
      );
      if (!span || span.to < first || span.from > last) continue;
      const lineWarn: string[] = [];
      const shift = l.shiftTemplateId ? (shiftById.get(l.shiftTemplateId) ?? null) : null;
      const byDay = new Map<string, Interval[]>();
      if (l.fullByContract) {
        // Vị trí tính đủ theo hợp đồng: không cần ca hay công.
      } else if (!l.postId) lineWarn.push('Dòng chưa gắn vị trí gác nên chưa tính được giờ thực tế');
      else
        for (const d of days) {
          if (!d.lockedAt || !d.inAt || !d.outAt || d.rosterEntry?.postId !== l.postId) continue;
          if (d.status !== 'ok' && d.status !== 'late') continue;
          const key = fromDate(d.workDate) as string;
          const iv: Interval = [d.inAt.getTime() + VN_OFFSET_MS, d.outAt.getTime() + VN_OFFSET_MS];
          byDay.set(key, [...(byDay.get(key) ?? []), iv]);
        }
      const minutes = new Map<string, number>();
      for (const [day, ivs] of byDay)
        minutes.set(day, coverageMinutes(ivs, l.quantity, shift ? dayWindow(day, shift) : undefined));
      const h0 = lineHours({
        month,
        schedule: l.serviceType.schedule,
        hoursPerDay: l.serviceType.hoursPerDay,
        quantity: l.quantity,
        span,
        actualMinutesByDay: minutes,
      });
      const h = l.fullByContract ? { ...h0, actual: h0.requiredActive } : h0;
      const unitPrice = Number(l.unitPrice.toString());
      detail.push({
        lineId: l.id,
        positionName: l.positionName,
        postName: l.postId ? (postName.get(l.postId) ?? null) : null,
        shiftName: shift?.name ?? null,
        serviceName: l.serviceType.name,
        quantity: l.quantity,
        unitPrice,
        hoursPerDay: l.serviceType.hoursPerDay,
        schedule: l.serviceType.schedule,
        requiredFullMonth: h.requiredFullMonth,
        requiredActive: h.requiredActive,
        actualHours: h.actual,
        amount: lineAmountByHours(l.quantity, unitPrice, h),
        ...(l.fullByContract ? { fullByContract: true } : {}),
        warnings: lineWarn,
      });
    }
    if (!detail.length)
      throw new ConflictException('Mục tiêu không có dòng hợp đồng hiệu lực trong tháng này');
    // Bảng giờ theo nhân viên × ngày cho bản in: công đã khóa tại các vị trí của dòng hợp đồng.
    const coveredPosts = new Set(lines.map((l) => l.postId).filter((x): x is string => !!x));
    const rosterMap = new Map<string, AcceptanceRosterRow>();
    for (const d of days) {
      if (
        !d.lockedAt ||
        !d.inAt ||
        !d.outAt ||
        !d.rosterEntry?.postId ||
        !coveredPosts.has(d.rosterEntry.postId)
      )
        continue;
      if (d.status !== 'ok' && d.status !== 'late') continue;
      const hrs = Math.round(((d.outAt.getTime() - d.inAt.getTime()) / 3_600_000) * 100) / 100;
      const row = rosterMap.get(d.employeeId) ?? { name: d.employee.person.fullName, total: 0, hours: {} };
      const key = fromDate(d.workDate) as string;
      row.hours[key] = Math.round(((row.hours[key] ?? 0) + hrs) * 100) / 100;
      row.total = Math.round((row.total + hrs) * 100) / 100;
      rosterMap.set(d.employeeId, row);
    }
    const roster = [...rosterMap.values()].sort((x, y) => x.name.localeCompare(y.name, 'vi'));
    const amount = detail.reduce((s, x) => s + x.amount, 0);
    const vatPercent = Number(c.vatPercent);
    const vatAmount = Math.round((amount * vatPercent) / 100);
    return {
      requiredHours: Math.round(detail.reduce((s, x) => s + x.requiredActive, 0) * 100) / 100,
      actualHours: Math.round(detail.reduce((s, x) => s + x.actualHours, 0) * 100) / 100,
      amount,
      vatPercent,
      vatAmount,
      total: amount + vatAmount,
      unlockedDays,
      detail: { lines: detail, warnings, roster },
    };
  }

  private view(r: {
    id: string;
    contractId: string;
    siteId: string;
    month: string;
    status: AcceptanceStatusCode;
    requiredHours: { toString(): string };
    actualHours: { toString(): string };
    amount: { toString(): string };
    vatPercent: { toString(): string };
    vatAmount: { toString(): string };
    total: { toString(): string };
    detail: unknown;
    unlockedDays: number;
    note: string | null;
    computedAt: Date;
    approvedAt: Date | null;
    confirmedAt: Date | null;
    proofName: string | null;
    proofKey: string | null;
    sentAt: Date | null;
  }) {
    return {
      id: r.id,
      contractId: r.contractId,
      siteId: r.siteId,
      month: r.month,
      status: r.status,
      statusLabel: ACCEPTANCE_STATUS_LABEL[r.status],
      requiredHours: Number(r.requiredHours.toString()),
      actualHours: Number(r.actualHours.toString()),
      amount: Number(r.amount.toString()),
      vatPercent: Number(r.vatPercent.toString()),
      vatAmount: Number(r.vatAmount.toString()),
      total: Number(r.total.toString()),
      detail: r.detail as AcceptanceDetail,
      unlockedDays: r.unlockedDays,
      note: r.note,
      computedAt: r.computedAt,
      approvedAt: r.approvedAt,
      confirmedAt: r.confirmedAt,
      sentAt: r.sentAt,
      proofName: r.proofName,
      hasProof: !!r.proofKey,
    };
  }

  /** Các mục tiêu cần nghiệm thu trong tháng (theo dòng hợp đồng hiệu lực) kèm biên bản nếu đã tạo. */
  async list(
    a: AuthContext,
    q: { month: string; status?: AcceptanceStatusCode | 'none'; contractId?: string; customerId?: string },
  ) {
    monthOf(q.month);
    const first = `${q.month}-01`;
    const last = `${q.month}-${String(daysInMonth(q.month)).padStart(2, '0')}`;
    const contracts = await this.db.contract.findMany({
      where: {
        AND: [
          contractWhere(a.scope),
          { status: { in: ['active', 'terminated', 'expired'] } },
          { startDate: { lte: toDate(last) }, endDate: { gte: toDate(first) } },
          q.contractId ? { id: q.contractId } : {},
          q.customerId ? { customerId: q.customerId } : {},
        ],
      },
      orderBy: { number: 'asc' },
      include: {
        customer: { select: { name: true } },
        lines: { select: { siteId: true, fromDate: true, closedFrom: true } },
      },
    });
    const reports = await this.db.acceptanceReport.findMany({
      where: { month: q.month, contractId: { in: contracts.map((c) => c.id) } },
    });
    const byKey = new Map(reports.map((r) => [`${r.contractId}|${r.siteId}`, r]));
    const siteIds = [...new Set(contracts.flatMap((c) => c.lines.map((l) => l.siteId)))];
    const sites = await this.db.site.findMany({
      where: { AND: [{ id: { in: siteIds } }, siteWhere(a.scope)] },
      select: { id: true, code: true, name: true },
    });
    const siteById = new Map(sites.map((s) => [s.id, s]));
    const rows = [];
    for (const c of contracts) {
      const used = new Set<string>();
      for (const l of c.lines) {
        if (used.has(l.siteId) || !siteById.has(l.siteId)) continue;
        if ((fromDate(l.fromDate) as string) > last) continue;
        if (l.closedFrom && (fromDate(l.closedFrom) as string) <= first) continue;
        used.add(l.siteId);
        const r = byKey.get(`${c.id}|${l.siteId}`);
        const status = r ? r.status : 'none';
        if (q.status && q.status !== status) continue;
        const s = siteById.get(l.siteId)!;
        rows.push({
          contractId: c.id,
          contractNumber: c.number,
          customer: c.customer.name,
          siteId: l.siteId,
          site: `${s.code} · ${s.name}`,
          month: q.month,
          status,
          statusLabel: r ? ACCEPTANCE_STATUS_LABEL[r.status] : 'Chưa lập',
          reportId: r?.id ?? null,
          amount: r ? Number(r.amount.toString()) : null,
          total: r ? Number(r.total.toString()) : null,
          actualHours: r ? Number(r.actualHours.toString()) : null,
          requiredHours: r ? Number(r.requiredHours.toString()) : null,
          unlockedDays: r?.unlockedDays ?? null,
        });
      }
    }
    return { month: q.month, rows };
  }

  async get(a: AuthContext, id: string) {
    const r = found(await this.db.acceptanceReport.findUnique({ where: { id } }));
    const c = await this.contract(a, r.contractId);
    const [customer, site, unit] = await Promise.all([
      this.db.customer.findUniqueOrThrow({ where: { id: c.customerId }, select: { name: true, code: true } }),
      this.db.site.findUniqueOrThrow({ where: { id: r.siteId }, select: { code: true, name: true } }),
      this.db.orgUnit.findUniqueOrThrow({ where: { id: c.orgUnitId }, select: { name: true } }),
    ]);
    return {
      ...this.view(r),
      contractNumber: c.number,
      customer: customer.name,
      site: `${site.code} · ${site.name}`,
      unit: unit.name,
    };
  }

  /** Lập hoặc tính lại biên bản nháp. Biên bản đã duyệt trở đi không tính lại. */
  async prepare(a: AuthContext, input: { contractId: string; siteId: string; month: string }, ip?: string) {
    const existing = await this.db.acceptanceReport.findUnique({
      where: { contractId_siteId_month: input },
    });
    if (existing && existing.status !== 'draft')
      throw new ConflictException('Biên bản đã duyệt, không tính lại');
    const c = await this.compute(a, input.contractId, input.siteId, input.month);
    const data = {
      requiredHours: c.requiredHours,
      actualHours: c.actualHours,
      amount: c.amount,
      vatPercent: c.vatPercent,
      vatAmount: c.vatAmount,
      total: c.total,
      detail: c.detail as never,
      unlockedDays: c.unlockedDays,
      computedAt: new Date(),
    };
    const row = existing
      ? await this.db.acceptanceReport.update({ where: { id: existing.id }, data })
      : await this.db.acceptanceReport.create({ data: { ...input, ...data } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: existing ? 'acceptance.recompute' : 'acceptance.create',
      entity: 'acceptance_report',
      entityId: row.id,
      after: { ...input, amount: c.amount, actualHours: c.actualHours, unlockedDays: c.unlockedDays },
      ip,
    });
    return this.get(a, row.id);
  }

  private async mineReport(a: AuthContext, id: string) {
    const r = found(await this.db.acceptanceReport.findUnique({ where: { id } }));
    await this.contract(a, r.contractId);
    return r;
  }

  async approve(a: AuthContext, id: string, note: string | null | undefined, ip?: string) {
    const r = await this.mineReport(a, id);
    if (r.status !== 'draft') throw new ConflictException('Biên bản không ở trạng thái nháp');
    await this.book.assertMonthEditable('contracts', r.month, a.user.id);
    // Tính lại ngay trước khi duyệt: số liệu phải khớp công đã khóa hiện tại.
    const c = await this.compute(a, r.contractId, r.siteId, r.month);
    if (c.unlockedDays)
      throw new ConflictException(`Còn ${c.unlockedDays} ngày công chưa khóa, chưa duyệt được`);
    await this.db.acceptanceReport.update({
      where: { id },
      data: {
        requiredHours: c.requiredHours,
        actualHours: c.actualHours,
        amount: c.amount,
        vatPercent: c.vatPercent,
        vatAmount: c.vatAmount,
        total: c.total,
        detail: c.detail as never,
        unlockedDays: 0,
        computedAt: new Date(),
        status: 'approved',
        approvedBy: a.user.id,
        approvedAt: new Date(),
        note: note ?? r.note,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'acceptance.approve',
      entity: 'acceptance_report',
      entityId: id,
      after: { amount: c.amount, actualHours: c.actualHours },
      ip,
    });
    return this.get(a, id);
  }

  /** Trả biên bản đã duyệt/xác nhận về nháp (chưa chuyển kế toán) để tính lại; xóa bằng chứng. */
  async reopen(a: AuthContext, id: string, ip?: string) {
    const r = await this.mineReport(a, id);
    if (r.status === 'draft') return this.get(a, id);
    await this.book.assertMonthEditable('contracts', r.month, a.user.id);
    if (r.status === 'sent') throw new ConflictException('Biên bản đã chuyển kế toán, không mở lại');
    await this.db.acceptanceReport.update({
      where: { id },
      data: {
        status: 'draft',
        approvedBy: null,
        approvedAt: null,
        confirmedBy: null,
        confirmedAt: null,
        proofKey: null,
        proofName: null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'acceptance.reopen',
      entity: 'acceptance_report',
      entityId: id,
      before: { status: r.status },
      ip,
    });
    return this.get(a, id);
  }

  async uploadProof(
    a: AuthContext,
    id: string,
    body: unknown,
    contentType: string,
    name: string,
    ip?: string,
  ) {
    const r = await this.mineReport(a, id);
    if (r.status !== 'approved' && r.status !== 'confirmed')
      throw new ConflictException('Chỉ tải bằng chứng khi biên bản đã duyệt');
    const buf = Buffer.isBuffer(body) ? body : null;
    if (!buf?.length) throw new UnprocessableEntityException('Thiếu file (ảnh JPEG/PNG hoặc PDF)');
    const isPdf = contentType.startsWith('application/pdf') && buf.subarray(0, 5).toString() === '%PDF-';
    const img = isPdf ? null : sniffImage(buf);
    if (!isPdf && !img) throw new UnprocessableEntityException('Chỉ nhận ảnh JPEG/PNG hoặc file PDF');
    if (!isPdf && buf.length > 3 * 1024 * 1024)
      throw new UnprocessableEntityException('Ảnh quá lớn (tối đa 3 MB)');
    const ext = isPdf ? 'pdf' : img!;
    const key = `acceptance/${id}/${randomBytes(9).toString('base64url')}.${ext}`;
    await this.storage.put(key, buf, isPdf ? 'application/pdf' : ext === 'jpg' ? 'image/jpeg' : 'image/png');
    await this.db.acceptanceReport.update({
      where: { id },
      data: { proofKey: key, proofName: name.slice(0, 190) },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'acceptance.proof',
      entity: 'acceptance_report',
      entityId: id,
      after: { name, bytes: buf.length },
      ip,
    });
    return this.get(a, id);
  }

  async proof(a: AuthContext, id: string) {
    const r = await this.mineReport(a, id);
    const f = r.proofKey ? await this.storage.get(r.proofKey) : null;
    if (!f) throw found(null);
    return { ...f, name: r.proofName ?? 'bien-ban' };
  }

  /** "Đã xác nhận": khách đã ký trên giấy; bắt buộc có file bằng chứng. */
  async confirm(a: AuthContext, id: string, ip?: string) {
    const r = await this.mineReport(a, id);
    if (r.status !== 'approved') throw new ConflictException('Biên bản chưa duyệt hoặc đã xác nhận');
    if (!r.proofKey) throw new ConflictException('Cần tải bằng chứng (bản đã ký) trước khi xác nhận');
    await this.db.acceptanceReport.update({
      where: { id },
      data: { status: 'confirmed', confirmedBy: a.user.id, confirmedAt: new Date() },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'acceptance.confirm',
      entity: 'acceptance_report',
      entityId: id,
      ip,
    });
    return this.get(a, id);
  }

  /** Chuyển kế toán xuất hóa đơn (hết luồng nghiệm thu). Thông báo cho các tài khoản kế toán. */
  async send(a: AuthContext, id: string, ip?: string) {
    const r = await this.mineReport(a, id);
    if (r.status !== 'confirmed') throw new ConflictException('Biên bản chưa xác nhận');
    await this.db.acceptanceReport.update({
      where: { id },
      data: { status: 'sent', sentBy: a.user.id, sentAt: new Date() },
    });
    // Chuyển kế toán thì sinh khoản phải thu của tháng; lỗi ở đây không chặn việc chuyển.
    await this.receivables.generate(a, { month: r.month, contractId: r.contractId }, ip).catch(() => null);
    const info = await this.get(a, id);
    const accountants = await this.db.userRole.findMany({
      where: { role: { code: 'accountant' }, user: { status: 'active' } },
      select: { userId: true },
    });
    const to = [...new Set(accountants.map((x) => x.userId))];
    if (to.length)
      await notify(this.db, to, {
        kind: 'acceptance_sent',
        contractId: r.contractId,
        code: info.contractNumber,
        message: info.customer,
        siteName: info.site,
        note: `tháng ${r.month.slice(5)}/${r.month.slice(0, 4)}`,
      });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'acceptance.send',
      entity: 'acceptance_report',
      entityId: id,
      ip,
    });
    return info;
  }
}
