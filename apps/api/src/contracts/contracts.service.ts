import { BadRequestException, ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  AMENDMENT_KIND_LABEL,
  amendmentProblem,
  contractValueOn,
  daysBetween,
  displayStatus,
  lineActiveOn,
  workDateOf,
  type AmendmentKindCode,
  type ContractLineLite,
} from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, paged, skipTake, toDate, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere, siteWhere } from '../scope/scope-where.js';
import { syncContractRequirements, type SyncResult } from './contract-requirements.js';

export interface LineInput {
  siteId: string;
  postId?: string | null;
  /** Bỏ trống: lấy tên vị trí trong danh mục (serviceTypeId). */
  positionName?: string;
  serviceTypeId: string;
  shiftTemplateId?: string | null;
  quantity: number;
  unitPrice: number;
  fromDate?: string;
  toDate?: string | null;
  note?: string | null;
  /** Nghiệm thu tính đủ giờ theo hợp đồng, không cần xếp ca. */
  fullByContract?: boolean;
}
export interface ContractInput {
  number: string;
  customerId: string;
  customerBranchId?: string | null;
  orgUnitId: string;
  ownerUserId?: string | null;
  status?: 'draft' | 'active';
  signedOn?: string | null;
  startDate: string;
  endDate: string;
  vatPercent?: number;
  serviceGroupId?: string | null;
  clientContact?: Record<string, unknown> | null;
  note?: string | null;
  lines?: LineInput[];
}
export type ContractUpdate = Partial<Omit<ContractInput, 'lines' | 'status'>> & {
  status?: 'draft' | 'active' | 'terminated' | 'cancelled';
};
export interface AmendmentInput {
  number: string;
  kind: AmendmentKindCode;
  effectiveFrom: string;
  signedOn?: string | null;
  newEndDate?: string | null;
  note?: string | null;
  newLines?: LineInput[];
  closeLineIds?: string[];
}
export interface ContractQuery {
  page: number;
  pageSize: number;
  q?: string;
  status?: string;
  customerId?: string;
  orgUnitId?: string;
  /** Chỉ hợp đồng hiệu lực còn không quá n ngày. */
  expiringWithin?: number;
}

const today = () => workDateOf(new Date());

type LineRow = {
  id: string;
  quantity: number;
  unitPrice: { toString(): string };
  fromDate: Date;
  toDate: Date | null;
  closedFrom: Date | null;
};
/** Ngày dùng để tính giá trị: hợp đồng nháp chưa tới ngày bắt đầu thì lấy ngày bắt đầu để thấy tổng tiền các dòng đang nhập. */
const valueDay = (status: string, start: string, day: string): string =>
  status === 'draft' && day < start ? start : day;

const lite = (l: LineRow): ContractLineLite => ({
  id: l.id,
  quantity: l.quantity,
  unitPrice: Number(l.unitPrice.toString()),
  fromDate: fromDate(l.fromDate) as string,
  toDate: fromDate(l.toDate),
  closedFrom: fromDate(l.closedFrom),
});

/**
 * Đổi tên vị trí trong danh mục thì dòng của hợp đồng NHÁP đổi theo. Hợp đồng đã hiệu lực/thanh lý/hủy giữ tên
 * lúc nhập; dòng đặt tên riêng (khác tên cũ trong danh mục) cũng giữ nguyên.
 */
async function renameDraftLines(db: ReturnType<typeof getPrisma>, typeId: string, from: string, to: string) {
  const lines = await db.contractLine.findMany({
    where: { serviceTypeId: typeId, positionName: from, contract: { status: 'draft' } },
    select: { id: true, postId: true },
  });
  if (!lines.length) return;
  await db.contractLine.updateMany({
    where: { id: { in: lines.map((l) => l.id) } },
    data: { positionName: to },
  });
  // Vị trí gác mang tên cũ và chỉ dòng nháp dùng thì đổi tên luôn (giữ định biên, lịch trực đã gắn).
  const postIds = [...new Set(lines.map((l) => l.postId).filter((x): x is string => !!x))];
  for (const postId of postIds) {
    const inUse = await db.contractLine.count({
      where: { postId, contract: { status: { not: 'draft' } } },
    });
    if (!inUse) await db.post.updateMany({ where: { id: postId, name: from }, data: { name: to } });
  }
}

@Injectable()
export class ContractsService {
  constructor(
    private readonly audit: AuditService,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async mine(a: AuthContext, id: string) {
    return found(await this.db.contract.findFirst({ where: { AND: [{ id }, contractWhere(a.scope)] } }));
  }

  // ---- Danh sách / chi tiết ---------------------------------------------
  async list(a: AuthContext, q: ContractQuery) {
    const t = today();
    const and: object[] = [contractWhere(a.scope)];
    if (q.q)
      and.push({
        OR: [
          { number: { contains: q.q } },
          { customer: { name: { contains: q.q } } },
          { customer: { code: { contains: q.q } } },
        ],
      });
    if (q.customerId) and.push({ customerId: q.customerId });
    if (q.orgUnitId) and.push({ orgUnitId: q.orgUnitId });
    if (q.status === 'expiring' || q.expiringWithin) {
      const days = q.expiringWithin ?? 90;
      const to = new Date(toDate(t).getTime() + days * 86_400_000);
      and.push({ status: 'active', endDate: { gte: toDate(t), lte: to } });
    } else if (q.status === 'expired') {
      // Gồm cả hợp đồng đã ghi trạng thái hết hạn (nhập từ hệ thống cũ) lẫn hợp đồng còn `active` nhưng quá ngày.
      and.push({ OR: [{ status: 'expired' }, { status: 'active', endDate: { lt: toDate(t) } }] });
    } else if (q.status === 'active') {
      and.push({ status: 'active', endDate: { gte: toDate(t) } });
    } else if (q.status) and.push({ status: q.status });
    const where = { AND: and };
    const include = {
      customer: { select: { id: true, code: true, name: true } },
      customerBranch: { select: { id: true, name: true, kind: true } },
      orgUnit: { select: { id: true, name: true } },
      owner: { select: { id: true, fullName: true } },
      serviceGroup: { select: { id: true, name: true } },
      lines: true,
    } as const;
    const orderBy = [{ endDate: 'asc' as const }, { number: 'asc' as const }];
    // Hợp đồng nháp luôn nằm đầu danh sách (cần xử lý trước), phần còn lại theo ngày hết hạn; phân trang chạy qua hai đoạn liền nhau.
    const draftWhere = { AND: [where, { status: 'draft' as const }] };
    const restWhere = { AND: [where, { status: { not: 'draft' as const } }] };
    const [nDraft, nRest] = await Promise.all([
      this.db.contract.count({ where: draftWhere }),
      this.db.contract.count({ where: restWhere }),
    ]);
    const { skip, take } = skipTake(q);
    const draftSkip = Math.min(skip, nDraft);
    const draftTake = Math.max(0, Math.min(take, nDraft - draftSkip));
    const [drafts, rest] = await Promise.all([
      draftTake > 0
        ? this.db.contract.findMany({ where: draftWhere, orderBy, skip: draftSkip, take: draftTake, include })
        : Promise.resolve([]),
      take - draftTake > 0
        ? this.db.contract.findMany({
            where: restWhere,
            orderBy,
            skip: Math.max(0, skip - nDraft),
            take: take - draftTake,
            include,
          })
        : Promise.resolve([]),
    ]);
    const rows = [...drafts, ...rest];
    const total = nDraft + nRest;
    return paged(
      rows.map(({ lines, ...c }) => ({
        ...c,
        startDate: fromDate(c.startDate),
        endDate: fromDate(c.endDate),
        signedOn: fromDate(c.signedOn),
        displayStatus: displayStatus(c.status, fromDate(c.endDate) as string, t),
        daysLeft: daysBetween(t, fromDate(c.endDate) as string),
        // Hợp đồng nháp chưa tới ngày bắt đầu vẫn tính giá trị theo các dòng đã nhập.
        value: contractValueOn(
          lines.map(lite),
          fromDate(c.endDate) as string,
          valueDay(c.status, fromDate(c.startDate) as string, t),
          Number(c.vatPercent),
        ),
      })),
      total,
      q,
    );
  }

  async get(a: AuthContext, id: string, asOf?: string) {
    const c = await this.mine(a, id);
    const full = await this.db.contract.findUniqueOrThrow({
      where: { id: c.id },
      include: {
        customer: { select: { id: true, code: true, name: true } },
        customerBranch: { select: { id: true, code: true, name: true, kind: true } },
        orgUnit: { select: { id: true, code: true, name: true } },
        owner: { select: { id: true, fullName: true } },
        serviceGroup: { select: { id: true, code: true, name: true } },
        amendments: { orderBy: [{ effectiveFrom: 'asc' }, { createdAt: 'asc' }] },
        lines: {
          orderBy: [{ fromDate: 'asc' }, { createdAt: 'asc' }],
          include: {
            site: { select: { id: true, code: true, name: true } },
            serviceType: { select: { id: true, code: true, name: true, hoursPerDay: true } },
          },
        },
      },
    });
    const t = today();
    const end = fromDate(full.endDate) as string;
    const day = valueDay(full.status, fromDate(full.startDate) as string, asOf ?? t);
    const vat = Number(full.vatPercent);
    return {
      ...full,
      startDate: fromDate(full.startDate),
      endDate: end,
      signedOn: fromDate(full.signedOn),
      displayStatus: displayStatus(full.status, end, t),
      daysLeft: daysBetween(t, end),
      asOf: day,
      value: contractValueOn(full.lines.map(lite), end, day, vat),
      amendments: full.amendments.map((m) => ({
        ...m,
        kindLabel: AMENDMENT_KIND_LABEL[m.kind],
        effectiveFrom: fromDate(m.effectiveFrom),
        signedOn: fromDate(m.signedOn),
        newEndDate: fromDate(m.newEndDate),
      })),
      lines: full.lines.map((l) => ({
        ...l,
        unitPrice: Number(l.unitPrice.toString()),
        fromDate: fromDate(l.fromDate),
        toDate: fromDate(l.toDate),
        closedFrom: fromDate(l.closedFrom),
        activeOnAsOf: lineActiveOn(lite(l), end, day),
      })),
    };
  }

  // ---- Kiểm tra liên kết --------------------------------------------------
  /** Nhóm dịch vụ mặc định cho hợp đồng mới: "Bảo vệ" (DV001), không có thì nhóm đầu tiên đang dùng. */
  private async defaultGroupId(): Promise<string | null> {
    const g =
      (await this.db.serviceType.findFirst({ where: { code: 'DV001', kind: 'group' } })) ??
      (await this.db.serviceType.findFirst({
        where: { kind: 'group', isActive: true },
        orderBy: { code: 'asc' },
      }));
    return g?.id ?? null;
  }

  private async checkLines(
    a: AuthContext,
    c: { customerId: string; customerBranchId: string | null },
    lines: LineInput[],
  ) {
    for (const l of lines) {
      if (l.toDate && l.fromDate && l.toDate < l.fromDate)
        throw new BadRequestException('Dòng hợp đồng có ngày kết thúc trước ngày bắt đầu');
      const site = await this.db.site.findFirst({
        where: { AND: [{ id: l.siteId }, siteWhere(a.scope)] },
      });
      if (!site) throw new BadRequestException('Mục tiêu không tồn tại hoặc ngoài phạm vi quản lý');
      if (site.customerId !== c.customerId)
        throw new BadRequestException(`Mục tiêu ${site.code} không thuộc khách hàng của hợp đồng`);
      if (c.customerBranchId && site.customerBranchId && site.customerBranchId !== c.customerBranchId)
        throw new BadRequestException(`Mục tiêu ${site.code} thuộc chi nhánh khách hàng khác`);
      if (l.postId) {
        const post = await this.db.post.findUnique({ where: { id: l.postId } });
        if (!post || post.siteId !== l.siteId)
          throw new BadRequestException('Vị trí gác không thuộc mục tiêu của dòng');
      }
      const type = await this.db.serviceType.findUnique({ where: { id: l.serviceTypeId } });
      if (!type || type.kind !== 'position')
        throw new BadRequestException('Vị trí trong danh mục không tồn tại');
      if (!l.positionName?.trim()) l.positionName = type.name.slice(0, 100);
      if (
        l.shiftTemplateId &&
        !(await this.db.shiftTemplate.findUnique({ where: { id: l.shiftTemplateId } }))
      )
        throw new BadRequestException('Mẫu ca không tồn tại');
    }
  }

  private lineData(contractId: string, amendmentId: string | null, l: LineInput, defaultFrom: string) {
    return {
      contractId,
      amendmentId,
      siteId: l.siteId,
      postId: l.postId ?? null,
      positionName: l.positionName ?? '',
      serviceTypeId: l.serviceTypeId,
      shiftTemplateId: l.shiftTemplateId ?? null,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      fromDate: toDate(l.fromDate ?? defaultFrom),
      toDate: l.toDate ? toDate(l.toDate) : null,
      note: l.note ?? null,
      fullByContract: l.fullByContract ?? false,
    };
  }

  private async checkHeader(
    a: AuthContext,
    input: {
      customerId: string;
      customerBranchId?: string | null;
      orgUnitId: string;
      ownerUserId?: string | null;
    },
  ) {
    if (!a.scope.unitIds.has(input.orgUnitId))
      throw new BadRequestException('Chi nhánh phụ trách ngoài phạm vi quản lý');
    if (!(await this.db.customer.findUnique({ where: { id: input.customerId } })))
      throw new BadRequestException('Khách hàng không tồn tại');
    if (input.customerBranchId) {
      const b = await this.db.customerBranch.findUnique({ where: { id: input.customerBranchId } });
      if (!b || b.customerId !== input.customerId)
        throw new BadRequestException('Chi nhánh khách hàng không thuộc khách hàng của hợp đồng');
    }
    if (input.ownerUserId && !(await this.db.user.findUnique({ where: { id: input.ownerUserId } })))
      throw new BadRequestException('Người phụ trách không tồn tại');
  }

  // ---- Tạo / sửa / xóa -----------------------------------------------------
  async create(a: AuthContext, input: ContractInput, ip?: string) {
    if (input.endDate < input.startDate) throw new BadRequestException('Ngày hết hạn trước ngày bắt đầu');
    await this.checkHeader(a, input);
    const lines = input.lines ?? [];
    await this.checkLines(
      a,
      { customerId: input.customerId, customerBranchId: input.customerBranchId ?? null },
      lines,
    );
    if (input.status === 'active' && !lines.length)
      throw new BadRequestException('Hợp đồng hiệu lực cần ít nhất một dòng dịch vụ');
    if ((input.status ?? 'draft') !== 'draft')
      await this.book.assertEditable('contracts', input.startDate, input.endDate, a.user.id);
    const row = await uniq(
      this.db.$transaction(async (tx) => {
        const c = await tx.contract.create({
          data: {
            number: input.number,
            customerId: input.customerId,
            customerBranchId: input.customerBranchId ?? null,
            orgUnitId: input.orgUnitId,
            ownerUserId: input.ownerUserId ?? a.user.id,
            status: input.status ?? 'draft',
            signedOn: input.signedOn ? toDate(input.signedOn) : null,
            startDate: toDate(input.startDate),
            endDate: toDate(input.endDate),
            vatPercent: input.vatPercent ?? 8,
            serviceGroupId: input.serviceGroupId ?? (await this.defaultGroupId()),
            clientContact: (input.clientContact ?? undefined) as never,
            note: input.note ?? null,
            createdBy: a.user.id,
          },
        });
        for (const l of lines)
          await tx.contractLine.create({ data: this.lineData(c.id, null, l, input.startDate) });
        return c;
      }),
      'Số hợp đồng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.create',
      entity: 'contract',
      entityId: row.id,
      after: { ...input, lines: lines.length },
      ip,
    });
    const sync = await syncContractRequirements(this.db, row.id);
    return { ...(await this.get(a, row.id)), requirementSync: sync };
  }

  async update(a: AuthContext, id: string, input: ContractUpdate, ip?: string) {
    const before = await this.mine(a, id);
    const next = {
      customerId: input.customerId ?? before.customerId,
      customerBranchId:
        input.customerBranchId === undefined ? before.customerBranchId : input.customerBranchId,
      orgUnitId: input.orgUnitId ?? before.orgUnitId,
      ownerUserId: input.ownerUserId === undefined ? before.ownerUserId : input.ownerUserId,
    };
    const lineCount = await this.db.contractLine.count({ where: { contractId: id } });
    const amendments = await this.db.contractAmendment.count({ where: { contractId: id } });
    if (
      (input.customerId && input.customerId !== before.customerId) ||
      input.customerBranchId !== undefined
    ) {
      if (lineCount)
        throw new ConflictException('Hợp đồng đã có dòng dịch vụ, không đổi khách hàng/chi nhánh khách');
    }
    if ((input.startDate || input.endDate) && amendments && !a.permissions.includes('*'))
      throw new ConflictException('Hợp đồng đã có phụ lục: gia hạn bằng phụ lục, không sửa ngày trực tiếp');
    await this.checkHeader(a, next);
    const start = input.startDate ?? (fromDate(before.startDate) as string);
    const end = input.endDate ?? (fromDate(before.endDate) as string);
    if (end < start) throw new BadRequestException('Ngày hết hạn trước ngày bắt đầu');
    if (input.status === 'active' && !lineCount)
      throw new BadRequestException('Hợp đồng hiệu lực cần ít nhất một dòng dịch vụ');
    if (input.serviceGroupId !== undefined) {
      if (before.status !== 'draft' && !a.permissions.includes('*'))
        throw new ForbiddenException('Chỉ quản trị viên được đổi dịch vụ của hợp đồng đã hiệu lực');
      if (input.serviceGroupId) {
        const g = await this.db.serviceType.findUnique({ where: { id: input.serviceGroupId } });
        if (!g || g.kind !== 'group') throw new BadRequestException('Nhóm dịch vụ không tồn tại');
      }
    }
    if (before.status === 'terminated' || before.status === 'cancelled')
      throw new ConflictException('Hợp đồng đã thanh lý/hủy, không sửa');
    const oldStart = fromDate(before.startDate) as string;
    const oldEnd = fromDate(before.endDate) as string;
    if (before.status !== 'draft') {
      // Chỉ phần ngày bị đổi (đầu hoặc cuối hợp đồng) mới ảnh hưởng số liệu đã khóa.
      if (start !== oldStart)
        await this.book.assertEditable(
          'contracts',
          start < oldStart ? start : oldStart,
          start < oldStart ? oldStart : start,
          a.user.id,
        );
      if (end !== oldEnd)
        await this.book.assertEditable(
          'contracts',
          end < oldEnd ? end : oldEnd,
          end < oldEnd ? oldEnd : end,
          a.user.id,
        );
    } else if (input.status && input.status !== 'draft') {
      await this.book.assertEditable('contracts', start, end, a.user.id);
    }
    await uniq(
      this.db.contract.update({
        where: { id },
        data: {
          number: input.number,
          customerId: input.customerId,
          customerBranchId: input.customerBranchId,
          orgUnitId: input.orgUnitId,
          ownerUserId: input.ownerUserId,
          status: input.status,
          signedOn: input.signedOn === undefined ? undefined : input.signedOn ? toDate(input.signedOn) : null,
          startDate: input.startDate ? toDate(input.startDate) : undefined,
          endDate: input.endDate ? toDate(input.endDate) : undefined,
          vatPercent: input.vatPercent,
          serviceGroupId: input.serviceGroupId,
          clientContact: input.clientContact as never,
          note: input.note,
        },
      }),
      'Số hợp đồng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.update',
      entity: 'contract',
      entityId: id,
      before: Object.fromEntries(Object.keys(input).map((k) => [k, (before as Record<string, unknown>)[k]])),
      after: input,
      ip,
    });
    const sync = await syncContractRequirements(this.db, id);
    return { ...(await this.get(a, id)), requirementSync: sync };
  }

  /**
   * Xóa hợp đồng nháp (chưa có phụ lục) hoặc hợp đồng đã hết hạn: xóa luôn mọi dòng, phụ lục, định biên sinh từ dòng,
   * thông báo hết hạn, tài liệu đính kèm và biên bản nghiệm thu nháp trong một transaction. Chặn khi hợp đồng hết hạn
   * đã có phiếu thu (tiền khách trả) hoặc biên bản nghiệm thu đã duyệt/gửi (chứng từ tiền). Áp dụng cả hợp đồng còn hiệu lực, đã thanh lý hoặc đã hủy.
   */
  async remove(a: AuthContext, id: string, ip?: string) {
    const c = await this.mine(a, id);
    if (c.status !== 'draft') await this.book.assertEditable('contracts', c.startDate, c.endDate, a.user.id);
    const expired = c.status === 'expired' || (c.status === 'active' && fromDate(c.endDate)! < today());
    // Đã thanh lý/hủy (thường do bấm nhầm) cũng xóa được, cùng điều kiện chặn như hợp đồng hết hạn.
    const closed = c.status === 'terminated' || c.status === 'cancelled';
    const live = (c.status === 'active' && !expired) || closed;
    if (c.status === 'draft' && (await this.db.contractAmendment.count({ where: { contractId: id } })))
      throw new ConflictException('Hợp đồng đã có phụ lục, không xóa');
    if (expired || live) {
      const [receivables, acceptances] = await Promise.all([
        this.db.receipt.count({ where: { receivable: { contractId: id } } }),
        this.db.acceptanceReport.count({ where: { contractId: id, status: { not: 'draft' } } }),
      ]);
      const left = [
        ...(receivables ? [`${receivables} phiếu thu (tiền khách đã trả)`] : []),
        ...(acceptances ? [`${acceptances} biên bản nghiệm thu đã duyệt/gửi`] : []),
      ];
      if (left.length) throw new ConflictException(`Không xóa được hợp đồng vì còn ${left.join(', ')}`);
    }
    const stats = await this.db.$transaction(async (tx) => {
      const lines = await tx.contractLine.findMany({
        where: { contractId: id },
        select: { id: true, postId: true },
      });
      const lineIds = lines.map((l) => l.id);
      await tx.postRequirement.deleteMany({ where: { contractLineId: { in: lineIds } } });
      await tx.contractLine.deleteMany({ where: { contractId: id } });
      await tx.contractAmendment.deleteMany({ where: { contractId: id } });
      await tx.contractExpiryNotice.deleteMany({ where: { contractId: id } });
      // Khoản phải thu (công nợ) chưa có phiếu thu thì xóa cùng hợp đồng.
      await tx.receivableNotice.deleteMany({ where: { receivable: { contractId: id } } });
      await tx.receivable.deleteMany({ where: { contractId: id } });
      await tx.contractDocument.deleteMany({ where: { contractId: id } });
      await tx.acceptanceReport.deleteMany({ where: { contractId: id } });
      await tx.contract.delete({ where: { id } });
      // Vị trí gác chỉ phục vụ hợp đồng này (không còn định biên, lịch ca, cảnh báo, giao ca, dòng hợp đồng khác) thì dọn luôn.
      let posts = 0;
      for (const postId of new Set(lines.flatMap((l) => (l.postId ? [l.postId] : [])))) {
        const used =
          (await tx.postRequirement.count({ where: { postId } })) +
          (await tx.contractLine.count({ where: { postId } })) +
          (await tx.rosterEntry.count({ where: { postId } })) +
          (await tx.alert.count({ where: { postId } })) +
          (await tx.attendanceEvent.count({ where: { postId } })) +
          (await tx.shiftHandover.count({ where: { postId } }));
        if (used === 0) {
          await tx.post.delete({ where: { id: postId } });
          posts++;
        }
      }
      return { lines: lines.length, posts };
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.delete',
      entity: 'contract',
      entityId: id,
      before: { number: c.number, status: c.status, ...stats },
      ip,
    });
  }

  // ---- Dòng hợp đồng gốc (chỉ khi nháp) --------------------------------------
  async addLine(a: AuthContext, id: string, input: LineInput, ip?: string) {
    const c = await this.mine(a, id);
    if (c.status !== 'draft')
      throw new ConflictException('Hợp đồng đã hiệu lực: đổi dòng dịch vụ bằng phụ lục');
    await this.checkLines(a, c, [input]);
    const row = await this.db.contractLine.create({
      data: this.lineData(id, null, input, fromDate(c.startDate) as string),
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.line.add',
      entity: 'contract',
      entityId: id,
      after: input,
      ip,
    });
    return row;
  }

  /**
   * Nháp: sửa mọi trường. Đang hiệu lực: chỉ quản trị viên (quyền `*`) sửa trực tiếp, KHÔNG được đổi đơn giá
   * (đổi giá bằng phụ lục để còn lịch sử). Thanh lý/hủy: không sửa.
   */
  async updateLine(a: AuthContext, id: string, lineId: string, input: Partial<LineInput>, ip?: string) {
    const c = await this.mine(a, id);
    const isAdmin = a.permissions.includes('*');
    if (c.status === 'terminated' || c.status === 'cancelled')
      throw new ConflictException('Hợp đồng đã thanh lý/hủy, không sửa');
    if (c.status !== 'draft' && !isAdmin)
      throw new ConflictException('Hợp đồng đã hiệu lực: đổi dòng dịch vụ bằng phụ lục');
    const line = found(await this.db.contractLine.findFirst({ where: { id: lineId, contractId: id } }));
    if (c.status !== 'draft')
      await this.book.assertEditable('contracts', line.fromDate, line.toDate ?? c.endDate, a.user.id);
    if (
      c.status !== 'draft' &&
      input.unitPrice !== undefined &&
      input.unitPrice !== Number(line.unitPrice.toString())
    )
      throw new ConflictException('Đơn giá của hợp đồng đã hiệu lực chỉ đổi bằng phụ lục "Đổi đơn giá"');
    const merged: LineInput = {
      siteId: input.siteId ?? line.siteId,
      // Đổi tên vị trí mà không chọn vị trí mới thì bỏ liên kết cũ để đồng bộ tìm/tạo lại theo tên.
      // Đổi vị trí trong danh mục (hoặc tên) mà không chọn vị trí gác mới: bỏ liên kết cũ để đồng bộ tạo/gắn lại.
      postId:
        input.postId !== undefined
          ? input.postId
          : (input.siteId && input.siteId !== line.siteId) ||
              (input.positionName && input.positionName !== line.positionName) ||
              (input.serviceTypeId && input.serviceTypeId !== line.serviceTypeId)
            ? null
            : line.postId,
      positionName:
        input.positionName ??
        (input.serviceTypeId && input.serviceTypeId !== line.serviceTypeId ? undefined : line.positionName),
      serviceTypeId: input.serviceTypeId ?? line.serviceTypeId,
      shiftTemplateId: input.shiftTemplateId === undefined ? line.shiftTemplateId : input.shiftTemplateId,
      quantity: input.quantity ?? line.quantity,
      unitPrice: input.unitPrice ?? Number(line.unitPrice.toString()),
      fromDate: input.fromDate ?? (fromDate(line.fromDate) as string),
      toDate: input.toDate === undefined ? fromDate(line.toDate) : input.toDate,
      note: input.note === undefined ? line.note : input.note,
      fullByContract: input.fullByContract ?? line.fullByContract,
    };
    await this.checkLines(a, c, [merged]);
    const row = await this.db.contractLine.update({
      where: { id: lineId },
      data: this.lineData(id, line.amendmentId, merged, fromDate(c.startDate) as string),
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.line.update',
      entity: 'contract',
      entityId: id,
      before: {
        lineId,
        positionName: line.positionName,
        quantity: line.quantity,
        fromDate: fromDate(line.fromDate),
        toDate: fromDate(line.toDate),
      },
      after: { lineId, ...input },
      ip,
    });
    // Dòng của hợp đồng đang hiệu lực vừa đổi tên vị trí: tạo/gắn lại vị trí gác theo tên mới.
    if (c.status === 'active') await syncContractRequirements(this.db, id);
    return row;
  }

  async removeLine(a: AuthContext, id: string, lineId: string, ip?: string) {
    const c = await this.mine(a, id);
    const gone = found(await this.db.contractLine.findFirst({ where: { id: lineId, contractId: id } }));
    if (c.status !== 'draft')
      await this.book.assertEditable('contracts', gone.fromDate, gone.toDate ?? c.endDate, a.user.id);
    if (c.status !== 'draft') {
      // Hợp đồng đã hiệu lực: chỉ quản trị viên xóa MỘT dòng (không đụng dòng khác), kèm định biên sinh từ dòng đó.
      if (!a.permissions.includes('*'))
        throw new ForbiddenException('Hợp đồng đã hiệu lực: bớt dòng dịch vụ bằng phụ lục');
      if (c.status === 'terminated' || c.status === 'cancelled')
        throw new ConflictException('Hợp đồng đã thanh lý/hủy, không sửa');
      await this.db.$transaction(async (tx) => {
        const line = await tx.contractLine.findUniqueOrThrow({
          where: { id: lineId },
          select: { postId: true },
        });
        await tx.postRequirement.deleteMany({ where: { contractLineId: lineId } });
        await tx.contractLine.delete({ where: { id: lineId } });
        const postId = line.postId;
        if (postId) {
          const used =
            (await tx.postRequirement.count({ where: { postId } })) +
            (await tx.contractLine.count({ where: { postId } })) +
            (await tx.rosterEntry.count({ where: { postId } })) +
            (await tx.alert.count({ where: { postId } })) +
            (await tx.attendanceEvent.count({ where: { postId } })) +
            (await tx.shiftHandover.count({ where: { postId } }));
          if (used === 0) await tx.post.delete({ where: { id: postId } });
        }
      });
    } else {
      if (await this.db.postRequirement.count({ where: { contractLineId: lineId } }))
        throw new ConflictException('Dòng đã sinh định biên, không xóa');
      await this.db.contractLine.delete({ where: { id: lineId } });
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.line.remove',
      entity: 'contract',
      entityId: id,
      before: { lineId },
      ip,
    });
  }

  /**
   * Gỡ một mục tiêu khỏi hợp đồng: xóa mọi dòng hợp đồng của mục tiêu, định biên sinh từ các dòng đó và vị trí gác
   * trở thành trống. Chỉ quản trị viên; hợp đồng thanh lý/hủy không sửa. Chặn khi mục tiêu đã có lượt chấm công
   * (dùng phụ lục "Bớt mục tiêu" để giữ lịch sử) hoặc có biên bản nghiệm thu đã duyệt cho hợp đồng này.
   */
  async siteRemovalPreview(a: AuthContext, id: string, siteId: string) {
    if (!a.permissions.includes('*'))
      throw new ForbiddenException('Chỉ quản trị viên được gỡ mục tiêu khỏi hợp đồng');
    const c = await this.mine(a, id);
    const site = found(await this.db.site.findUnique({ where: { id: siteId } }));
    const lines = await this.db.contractLine.findMany({
      where: { contractId: id, siteId },
      select: { id: true, postId: true },
    });
    if (lines.length === 0) throw new ConflictException('Mục tiêu không có dòng nào trong hợp đồng này');
    const lineIds = lines.map((l) => l.id);
    const blockers: string[] = [];
    if (c.status === 'terminated' || c.status === 'cancelled')
      blockers.push('Hợp đồng đã thanh lý/hủy, không sửa');
    const events = await this.db.attendanceEvent.count({ where: { siteId } });
    if (events > 0)
      blockers.push(
        `Mục tiêu đã có ${events} lượt chấm công (bất biến): dùng phụ lục "Bớt mục tiêu" thay vì xóa`,
      );
    const approved = await this.db.acceptanceReport.count({
      where: { contractId: id, siteId, status: { not: 'draft' } },
    });
    if (approved > 0) blockers.push(`Có ${approved} biên bản nghiệm thu đã duyệt/gửi cho mục tiêu này`);
    const requirements = await this.db.postRequirement.count({ where: { contractLineId: { in: lineIds } } });
    const drafts = await this.db.acceptanceReport.count({
      where: { contractId: id, siteId, status: 'draft' },
    });
    return {
      contractNumber: c.number,
      siteId,
      siteCode: site.code,
      siteName: site.name,
      lines: lines.length,
      requirements,
      draftAcceptances: drafts,
      blockers,
      canRemove: blockers.length === 0,
    };
  }

  async removeSite(a: AuthContext, id: string, siteId: string, ip?: string) {
    const p = await this.siteRemovalPreview(a, id, siteId);
    if (p.blockers.length) throw new ConflictException(`Không gỡ được mục tiêu: ${p.blockers.join('; ')}`);
    const contract = await this.mine(a, id);
    if (contract.status !== 'draft') {
      const siteLines = await this.db.contractLine.findMany({ where: { contractId: id, siteId } });
      for (const l of siteLines)
        await this.book.assertEditable('contracts', l.fromDate, l.toDate ?? contract.endDate, a.user.id);
    }
    await this.db.$transaction(async (tx) => {
      const lines = await tx.contractLine.findMany({
        where: { contractId: id, siteId },
        select: { id: true, postId: true },
      });
      const lineIds = lines.map((l) => l.id);
      await tx.postRequirement.deleteMany({ where: { contractLineId: { in: lineIds } } });
      await tx.contractLine.deleteMany({ where: { id: { in: lineIds } } });
      await tx.acceptanceReport.deleteMany({ where: { contractId: id, siteId, status: 'draft' } });
      // Vị trí gác chỉ phục vụ các dòng này (không còn định biên, lịch ca, cảnh báo, giao ca) thì dọn luôn.
      const postIds = [...new Set(lines.flatMap((l) => (l.postId ? [l.postId] : [])))];
      for (const postId of postIds) {
        const used =
          (await tx.postRequirement.count({ where: { postId } })) +
          (await tx.contractLine.count({ where: { postId } })) +
          (await tx.rosterEntry.count({ where: { postId } })) +
          (await tx.alert.count({ where: { postId } })) +
          (await tx.shiftHandover.count({ where: { postId } }));
        if (used === 0) await tx.post.delete({ where: { id: postId } });
      }
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.site.remove',
      entity: 'contract',
      entityId: id,
      before: {
        siteId,
        siteCode: p.siteCode,
        lines: p.lines,
        requirements: p.requirements,
        draftAcceptances: p.draftAcceptances,
      },
      ip,
    });
    return { ok: true, lines: p.lines, requirements: p.requirements };
  }

  // ---- Phụ lục -----------------------------------------------------------------
  async addAmendment(a: AuthContext, id: string, input: AmendmentInput, ip?: string) {
    const c = await this.mine(a, id);
    if (c.status !== 'active') throw new ConflictException('Chỉ lập phụ lục cho hợp đồng đang hiệu lực');
    await this.book.assertEditable('contracts', input.effectiveFrom, null, a.user.id);
    const newLines = input.newLines ?? [];
    const closeIds = [...new Set(input.closeLineIds ?? [])];
    const start = fromDate(c.startDate) as string;
    const end = fromDate(c.endDate) as string;
    const problem = amendmentProblem({
      kind: input.kind,
      effectiveFrom: input.effectiveFrom,
      newEndDate: input.newEndDate,
      contractStart: start,
      contractEnd: end,
      newLines: newLines.length,
      closeLines: closeIds.length,
    });
    if (problem) throw new BadRequestException(problem);
    const closing = closeIds.length
      ? await this.db.contractLine.findMany({ where: { id: { in: closeIds }, contractId: id } })
      : [];
    if (closing.length !== closeIds.length)
      throw new BadRequestException('Dòng bị thay không thuộc hợp đồng');
    for (const l of closing) {
      if (l.closedFrom) throw new BadRequestException('Dòng đã bị đóng bởi phụ lục trước');
      if (fromDate(l.fromDate)! >= input.effectiveFrom)
        throw new BadRequestException('Ngày hiệu lực phụ lục phải sau ngày bắt đầu của dòng bị thay');
    }
    await this.checkLines(a, c, newLines);
    const row = await uniq(
      this.db.$transaction(async (tx) => {
        const m = await tx.contractAmendment.create({
          data: {
            contractId: id,
            number: input.number,
            kind: input.kind,
            effectiveFrom: toDate(input.effectiveFrom),
            signedOn: input.signedOn ? toDate(input.signedOn) : null,
            newEndDate: input.kind === 'extend' && input.newEndDate ? toDate(input.newEndDate) : null,
            note: input.note ?? null,
            createdBy: a.user.id,
          },
        });
        if (closeIds.length)
          await tx.contractLine.updateMany({
            where: { id: { in: closeIds } },
            data: { closedFrom: toDate(input.effectiveFrom), closedByAmendmentId: m.id },
          });
        for (const l of newLines)
          await tx.contractLine.create({
            data: {
              ...this.lineData(id, m.id, { ...l, fromDate: input.effectiveFrom }, input.effectiveFrom),
            },
          });
        if (input.kind === 'extend' && input.newEndDate) {
          await tx.contract.update({ where: { id }, data: { endDate: toDate(input.newEndDate) } });
          // Dòng còn hiệu lực đang kết thúc đúng ngày hết hạn cũ và định biên gắn với các dòng đó cũng được gia hạn theo.
          const live = await tx.contractLine.findMany({
            where: { contractId: id, closedFrom: null, toDate: toDate(end) },
            select: { id: true },
          });
          const ids = live.map((x) => x.id);
          if (ids.length) {
            await tx.contractLine.updateMany({
              where: { id: { in: ids } },
              data: { toDate: toDate(input.newEndDate) },
            });
            await tx.postRequirement.updateMany({
              where: { contractLineId: { in: ids }, toDate: toDate(end) },
              data: { toDate: toDate(input.newEndDate) },
            });
          }
        }
        return m;
      }),
      'Số phụ lục đã tồn tại trong hợp đồng',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.amendment.create',
      entity: 'contract',
      entityId: id,
      after: { ...input, newLines: newLines.length },
      ip,
    });
    const sync = await syncContractRequirements(this.db, id);
    return this.get(a, id).then((d) => ({ amendmentId: row.id, contract: d, requirementSync: sync }));
  }

  // ---- Định biên sinh từ hợp đồng (C2) -----------------------------------------
  /** Sinh lại định biên từ dòng hợp đồng (nút "Đồng bộ định biên", dùng sau khi sửa vị trí/ca hoặc định biên tay). */
  async syncRequirements(a: AuthContext, id: string, ip?: string): Promise<SyncResult> {
    await this.mine(a, id);
    const res = await syncContractRequirements(this.db, id);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.sync_requirements',
      entity: 'contract',
      entityId: id,
      after: {
        created: res.created,
        updated: res.updated,
        removed: res.removed,
        skipped: res.skipped.length,
      },
      ip,
    });
    return res;
  }

  /** Sinh định biên cho mọi hợp đồng đang hiệu lực trong phạm vi (dùng cho dữ liệu nhập từ hệ thống cũ). */
  async syncAllRequirements(a: AuthContext, ip?: string) {
    const rows = await this.db.contract.findMany({
      where: { AND: [contractWhere(a.scope), { status: 'active' }] },
      select: { id: true },
    });
    const total = { contracts: rows.length, created: 0, updated: 0, removed: 0, postsCreated: 0, skipped: 0 };
    for (const r of rows) {
      const res = await syncContractRequirements(this.db, r.id);
      total.created += res.created;
      total.updated += res.updated;
      total.removed += res.removed;
      total.postsCreated += res.postsCreated ?? 0;
      total.skipped += res.skipped.length;
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'contract.sync_requirements',
      entity: 'contract',
      entityId: 'all',
      after: total,
      ip,
    });
    return total;
  }

  /** Định biên hợp đồng so với quân số xếp ca ở một ngày: mỗi dòng đang hiệu lực một hàng. */
  async staffing(a: AuthContext, id: string, date?: string) {
    const c = await this.mine(a, id);
    const day = date ?? today();
    const end = fromDate(c.endDate) as string;
    const lines = await this.db.contractLine.findMany({
      where: { contractId: id },
      orderBy: [{ fromDate: 'asc' }, { createdAt: 'asc' }],
      include: { site: { select: { id: true, code: true, name: true } } },
    });
    const postIds = lines.map((l) => l.postId).filter((x): x is string => !!x);
    const posts = new Map(
      (await this.db.post.findMany({ where: { id: { in: postIds } }, select: { id: true, name: true } })).map(
        (p) => [p.id, p],
      ),
    );
    const dayDate = toDate(day);
    const reqs = await this.db.postRequirement.findMany({
      where: {
        postId: { in: postIds },
        fromDate: { lte: dayDate },
        OR: [{ toDate: null }, { toDate: { gte: dayDate } }],
      },
      include: { shiftTemplate: { select: { name: true } } },
    });
    const rows = [];
    for (const l of lines) {
      if (!lineActiveOn(lite(l), end, day)) continue;
      const mine = l.postId ? reqs.filter((r) => r.postId === l.postId) : [];
      const planned = mine.reduce((sum, r) => sum + r.headcount, 0);
      const rostered = l.postId
        ? await this.db.rosterEntry.count({
            where: { postId: l.postId, workDate: dayDate, status: 'planned' },
          })
        : null;
      // Hợp đồng chỉ cho biết vị trí, số lượng và thời hạn; ca và số người mỗi ca là định biên người dùng chia.
      const state = !l.postId ? 'no_post' : !mine.length ? 'no_shift' : planned < l.quantity ? 'short' : 'ok';
      rows.push({
        lineId: l.id,
        site: l.site,
        post: l.postId ? (posts.get(l.postId) ?? null) : null,
        positionName: l.positionName,
        required: l.quantity,
        planned,
        shifts: mine.map((r) => ({ name: r.shiftTemplate.name, headcount: r.headcount })),
        rostered,
        diff: rostered == null || !planned ? null : rostered - planned,
        state,
      });
    }
    return { date: day, contractId: id, rows };
  }

  // ---- Chi nhánh khách hàng ---------------------------------------------------
  async listBranches(a: AuthContext, q: { customerId?: string; q?: string }) {
    const where = {
      ...(q.customerId ? { customerId: q.customerId } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
    };
    const rows = await this.db.customerBranch.findMany({
      where,
      orderBy: [{ customerId: 'asc' }, { kind: 'asc' }, { name: 'asc' }],
      include: {
        customer: { select: { id: true, code: true, name: true } },
        _count: { select: { sites: true, contracts: true } },
      },
    });
    // Người xem chỉ thấy chi nhánh khách của khách hàng có mục tiêu trong phạm vi (hoặc admin thấy hết).
    if (a.permissions.includes('*')) return rows;
    const visible = new Set(
      (
        await this.db.site.findMany({
          where: {
            AND: [siteWhere(a.scope), { customerId: { in: [...new Set(rows.map((r) => r.customerId))] } }],
          },
          select: { customerId: true },
          distinct: ['customerId'],
        })
      ).map((s) => s.customerId),
    );
    return rows.filter((r) => visible.has(r.customerId));
  }

  async createBranch(
    a: AuthContext,
    input: {
      customerId: string;
      code: string;
      name: string;
      kind?: 'head_office' | 'branch';
      address?: string | null;
    },
    ip?: string,
  ) {
    if (!(await this.db.customer.findUnique({ where: { id: input.customerId } })))
      throw new BadRequestException('Khách hàng không tồn tại');
    const row = await uniq(
      this.db.customerBranch.create({ data: { ...input, kind: input.kind ?? 'branch' } }),
      'Mã chi nhánh khách hàng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_branch.create',
      entity: 'customer_branch',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }

  async updateBranch(
    a: AuthContext,
    id: string,
    input: {
      code?: string;
      name?: string;
      kind?: 'head_office' | 'branch';
      address?: string | null;
      isActive?: boolean;
    },
    ip?: string,
  ) {
    found(await this.db.customerBranch.findUnique({ where: { id } }));
    const row = await uniq(
      this.db.customerBranch.update({ where: { id }, data: input }),
      'Mã chi nhánh khách hàng đã tồn tại',
    );
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_branch.update',
      entity: 'customer_branch',
      entityId: id,
      after: input,
      ip,
    });
    return row;
  }

  // ---- Loại dịch vụ ---------------------------------------------------------------
  async listServiceTypes() {
    const rows = await this.db.serviceType.findMany({
      orderBy: [{ isActive: 'desc' }, { code: 'asc' }],
      include: { _count: { select: { lines: true, contracts: true } } },
    });
    return rows.map(({ _count, ...r }) => ({
      ...r,
      usedLines: r.kind === 'group' ? _count.contracts : _count.lines,
      canDelete: _count.lines === 0 && _count.contracts === 0,
    }));
  }

  /** Xóa loại dịch vụ chưa dùng ở dòng hợp đồng nào (đã dùng thì chỉ tắt hoạt động). */
  async deleteServiceType(a: AuthContext, id: string, ip?: string) {
    const row = found(await this.db.serviceType.findUnique({ where: { id } }));
    const n =
      (await this.db.contractLine.count({ where: { serviceTypeId: id } })) +
      (await this.db.contract.count({ where: { serviceGroupId: id } }));
    if (n > 0)
      throw new ConflictException({
        code: 'has_children',
        message: `Không xóa được vì đang dùng ở ${n} dòng hợp đồng. Có thể tắt hoạt động thay vì xóa.`,
      });
    await this.db.serviceType.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'service_type.delete',
      entity: 'service_type',
      entityId: id,
      before: { code: row.code, name: row.name },
      ip,
    });
  }

  async createServiceType(
    a: AuthContext,
    input: {
      code: string;
      name: string;
      hoursPerDay: number;
      schedule?: 'all_days' | 'workdays';
      kind?: 'group' | 'position';
    },
    ip?: string,
  ) {
    const row = await uniq(this.db.serviceType.create({ data: input }), 'Mã loại dịch vụ đã tồn tại');
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'service_type.create',
      entity: 'service_type',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }

  async updateServiceType(
    a: AuthContext,
    id: string,
    input: {
      code?: string;
      name?: string;
      hoursPerDay?: number;
      schedule?: 'all_days' | 'workdays';
      kind?: 'group' | 'position';
      isActive?: boolean;
    },
    ip?: string,
  ) {
    const old = found(await this.db.serviceType.findUnique({ where: { id } }));
    const row = await uniq(
      this.db.serviceType.update({ where: { id }, data: input }),
      'Mã loại dịch vụ đã tồn tại',
    );
    if (row.name !== old.name) await renameDraftLines(this.db, id, old.name, row.name);
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'service_type.update',
      entity: 'service_type',
      entityId: id,
      after: input,
      ip,
    });
    return row;
  }
}
