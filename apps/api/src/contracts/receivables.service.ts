import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AGING_BUCKETS, agingBucket, overdueDays, receivableDueDate, type AgingBucket } from '@bvsv/shared';
import { BookLockService } from '../book-lock/book-lock.service.js';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere } from '../scope/scope-where.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export type ReceivableStatus = 'unpaid' | 'partial' | 'paid';
const todayStr = () => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

export interface ReceivableInput {
  contractId: string;
  amendmentId?: string | null;
  periodFrom: string;
  periodTo: string;
  amount: number;
  note?: string | null;
}

/** Trạng thái theo số đã thu so với số phải thu (phiếu thu tùy chọn: không có phiếu = chưa thu). */
export const receivableStatus = (amount: number, received: number): ReceivableStatus =>
  received <= 0 ? 'unpaid' : received >= amount ? 'paid' : 'partial';

export const RECEIVABLE_STATUS_LABEL: Record<ReceivableStatus, string> = {
  unpaid: 'Chưa thu',
  partial: 'Thu một phần',
  paid: 'Đã thu đủ',
};

/**
 * Lịch phải thu theo tháng (C5, D26): mỗi dòng một kỳ thanh toán của hợp đồng; phiếu thu ghi tiền khách đã trả.
 * Phạm vi theo chi nhánh phụ trách của hợp đồng. Không xóa khoản phải thu đã có phiếu thu.
 */
@Injectable()
export class ReceivablesService {
  constructor(
    private readonly audit: AuditService,
    private readonly book: BookLockService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private async contract(a: AuthContext, id: string) {
    return found(await this.db.contract.findFirst({ where: { AND: [{ id }, contractWhere(a.scope)] } }));
  }

  private async mine(a: AuthContext, id: string) {
    const r = found(await this.db.receivable.findUnique({ where: { id }, include: { receipts: true } }));
    await this.contract(a, r.contractId);
    return r;
  }

  private shape(r: {
    id: string;
    contractId: string;
    amendmentId: string | null;
    month: string;
    periodFrom: Date;
    periodTo: Date;
    amount: unknown;
    note: string | null;
    generatedMonth: string | null;
    contract: { number: string; customer: { name: string } };
    amendment: { number: string } | null;
    receipts: {
      id: string;
      amount: unknown;
      receivedOn: Date;
      voucherNo: string | null;
      note: string | null;
    }[];
  }) {
    const amount = Number(r.amount);
    const received = r.receipts.reduce((s, x) => s + Number(x.amount), 0);
    const status = receivableStatus(amount, received);
    const dueDate = receivableDueDate(fromDate(r.periodTo) as string);
    const late = amount - received > 0 ? overdueDays(dueDate, todayStr()) : 0;
    return {
      id: r.id,
      contractId: r.contractId,
      contractNumber: r.contract.number,
      customer: r.contract.customer.name,
      amendmentId: r.amendmentId,
      amendmentNumber: r.amendment?.number ?? null,
      month: r.month,
      periodFrom: fromDate(r.periodFrom),
      periodTo: fromDate(r.periodTo),
      amount,
      received,
      outstanding: Math.max(0, amount - received),
      dueDate,
      overdueDays: late,
      bucket: agingBucket(late),
      generated: r.generatedMonth != null,
      status,
      statusLabel: RECEIVABLE_STATUS_LABEL[status],
      note: r.note,
      receipts: r.receipts.map((x) => ({
        id: x.id,
        amount: Number(x.amount),
        receivedOn: fromDate(x.receivedOn),
        voucherNo: x.voucherNo,
        note: x.note,
      })),
    };
  }

  async list(
    a: AuthContext,
    q: {
      month?: string;
      contractId?: string;
      customerId?: string;
      status?: ReceivableStatus | 'overdue';
    },
  ) {
    if (q.month && !MONTH.test(q.month)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
    const rows = await this.db.receivable.findMany({
      where: {
        month: q.month,
        contractId: q.contractId,
        contract: { AND: [contractWhere(a.scope), q.customerId ? { customerId: q.customerId } : {}] },
      },
      orderBy: [{ month: 'asc' }, { contract: { number: 'asc' } }, { periodFrom: 'asc' }],
      include: {
        contract: { select: { number: true, customer: { select: { name: true } } } },
        amendment: { select: { number: true } },
        receipts: { orderBy: { receivedOn: 'asc' } },
      },
    });
    const items = rows
      .map((r) => this.shape(r))
      .filter((r) => (!q.status ? true : q.status === 'overdue' ? r.overdueDays > 0 : r.status === q.status));
    const sum = (f: (r: (typeof items)[number]) => number) => items.reduce((s, r) => s + f(r), 0);
    return {
      items,
      totals: {
        amount: sum((r) => r.amount),
        received: sum((r) => r.received),
        outstanding: sum((r) => r.outstanding),
      },
    };
  }

  private async check(a: AuthContext, i: ReceivableInput) {
    await this.contract(a, i.contractId);
    if (i.periodTo < i.periodFrom) throw new BadRequestException('Đến ngày phải sau hoặc bằng từ ngày');
    if (i.amendmentId) {
      const am = await this.db.contractAmendment.findFirst({
        where: { id: i.amendmentId, contractId: i.contractId },
      });
      if (!am) throw new BadRequestException('Phụ lục không thuộc hợp đồng này');
    }
  }

  async create(a: AuthContext, i: ReceivableInput, ip?: string) {
    await this.check(a, i);
    await this.book.assertEditable('contracts', i.periodFrom, i.periodTo, a.user.id);
    const r = await this.db.receivable.create({
      data: {
        contractId: i.contractId,
        amendmentId: i.amendmentId ?? null,
        month: i.periodFrom.slice(0, 7),
        periodFrom: toDate(i.periodFrom),
        periodTo: toDate(i.periodTo),
        amount: i.amount,
        note: i.note ?? null,
        createdBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'receivable.create',
      entity: 'receivable',
      entityId: r.id,
      after: { ...i },
      ip,
    });
    return this.get(a, r.id);
  }

  async get(a: AuthContext, id: string) {
    await this.mine(a, id);
    const r = found(
      await this.db.receivable.findUnique({
        where: { id },
        include: {
          contract: { select: { number: true, customer: { select: { name: true } } } },
          amendment: { select: { number: true } },
          receipts: { orderBy: { receivedOn: 'asc' } },
        },
      }),
    );
    return this.shape(r);
  }

  async update(a: AuthContext, id: string, i: Omit<ReceivableInput, 'contractId'>, ip?: string) {
    const cur = await this.mine(a, id);
    await this.check(a, { ...i, contractId: cur.contractId });
    await this.book.assertEditable('contracts', cur.periodFrom, cur.periodTo, a.user.id);
    await this.book.assertEditable('contracts', i.periodFrom, i.periodTo, a.user.id);
    await this.db.receivable.update({
      where: { id },
      data: {
        amendmentId: i.amendmentId ?? null,
        month: i.periodFrom.slice(0, 7),
        periodFrom: toDate(i.periodFrom),
        periodTo: toDate(i.periodTo),
        amount: i.amount,
        note: i.note ?? null,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'receivable.update',
      entity: 'receivable',
      entityId: id,
      before: { amount: Number(cur.amount), month: cur.month },
      after: { ...i },
      ip,
    });
    return this.get(a, id);
  }

  async remove(a: AuthContext, id: string, ip?: string) {
    const cur = await this.mine(a, id);
    await this.book.assertEditable('contracts', cur.periodFrom, cur.periodTo, a.user.id);
    if (cur.receipts.length)
      throw new ConflictException('Khoản phải thu đã có phiếu thu, xóa phiếu thu trước');
    await this.db.receivable.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'receivable.delete',
      entity: 'receivable',
      entityId: id,
      before: { contractId: cur.contractId, month: cur.month, amount: Number(cur.amount) },
      ip,
    });
    return { ok: true };
  }

  async addReceipt(
    a: AuthContext,
    id: string,
    i: { amount: number; receivedOn: string; voucherNo?: string | null; note?: string | null },
    ip?: string,
  ) {
    await this.mine(a, id);
    await this.book.assertEditable('contracts', i.receivedOn, null, a.user.id);
    const r = await this.db.receipt.create({
      data: {
        receivableId: id,
        amount: i.amount,
        receivedOn: toDate(i.receivedOn),
        voucherNo: i.voucherNo ?? null,
        note: i.note ?? null,
        createdBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'receipt.create',
      entity: 'receipt',
      entityId: r.id,
      after: { receivableId: id, ...i },
      ip,
    });
    return this.get(a, id);
  }

  async removeReceipt(a: AuthContext, id: string, receiptId: string, ip?: string) {
    const cur = await this.mine(a, id);
    const rc = found(cur.receipts.find((x) => x.id === receiptId));
    await this.book.assertEditable('contracts', rc.receivedOn, null, a.user.id);
    await this.db.receipt.delete({ where: { id: rc.id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'receipt.delete',
      entity: 'receipt',
      entityId: rc.id,
      before: { receivableId: id, amount: Number(rc.amount) },
      ip,
    });
    return this.get(a, id);
  }

  /** Tuổi nợ: số còn phải thu theo hợp đồng, chia theo số ngày quá hạn (hạn = hết kỳ + 30 ngày). */
  async aging(a: AuthContext, q: { customerId?: string }) {
    const { items } = await this.list(a, { customerId: q.customerId });
    const byContract = new Map<
      string,
      { contractId: string; contractNumber: string; customer: string } & Record<AgingBucket, number> & {
          total: number;
        }
    >();
    for (const r of items) {
      if (r.outstanding <= 0) continue;
      const row =
        byContract.get(r.contractId) ??
        byContract
          .set(r.contractId, {
            contractId: r.contractId,
            contractNumber: r.contractNumber,
            customer: r.customer,
            notDue: 0,
            d1_30: 0,
            d31_60: 0,
            d61_90: 0,
            d90plus: 0,
            total: 0,
          })
          .get(r.contractId)!;
      row[r.bucket] += r.outstanding;
      row.total += r.outstanding;
    }
    const rows = [...byContract.values()].sort((x, y) => y.total - x.total);
    const totals = Object.fromEntries(AGING_BUCKETS.map((b) => [b, rows.reduce((s, x) => s + x[b], 0)]));
    return {
      asOf: todayStr(),
      rows,
      totals: { ...totals, total: rows.reduce((s, x) => s + x.total, 0) } as Record<
        AgingBucket | 'total',
        number
      >,
    };
  }

  /**
   * Sinh khoản phải thu từ biên bản nghiệm thu đã xác nhận/chuyển kế toán: mỗi hợp đồng × tháng một khoản,
   * tiền = tổng thành tiền gồm VAT của các biên bản. Chạy lại cập nhật số tiền của khoản đã sinh; tháng đã có khoản
   * nhập tay hoặc từ app cũ thì bỏ qua để không tính hai lần.
   */
  async generate(a: AuthContext, q: { month: string; contractId?: string }, ip?: string) {
    if (!MONTH.test(q.month)) throw new BadRequestException('Tháng phải có dạng YYYY-MM');
    const res = { created: 0, updated: 0, skipped: [] as { contractNumber: string; reason: string }[] };
    const reports = await this.db.acceptanceReport.findMany({
      where: {
        month: q.month,
        status: { in: ['confirmed', 'sent'] },
        contract: { AND: [contractWhere(a.scope), q.contractId ? { id: q.contractId } : {}] },
      },
      select: { contractId: true, total: true, contract: { select: { number: true } } },
    });
    const byContract = new Map<string, { number: string; total: number }>();
    for (const r of reports) {
      const e = byContract.get(r.contractId) ?? { number: r.contract.number, total: 0 };
      e.total += Number(r.total);
      byContract.set(r.contractId, e);
    }
    const [y, m] = [Number(q.month.slice(0, 4)), Number(q.month.slice(5))];
    const periodFrom = toDate(`${q.month}-01`);
    const periodTo = toDate(
      `${q.month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`,
    );
    for (const [contractId, e] of byContract) {
      if (e.total <= 0) continue;
      const gen = await this.db.receivable.findUnique({
        where: { contractId_generatedMonth: { contractId, generatedMonth: q.month } },
      });
      if (gen) {
        if (Number(gen.amount) !== e.total) {
          await this.db.receivable.update({ where: { id: gen.id }, data: { amount: e.total } });
          res.updated++;
        }
        continue;
      }
      const other = await this.db.receivable.count({ where: { contractId, month: q.month } });
      if (other) {
        res.skipped.push({
          contractNumber: e.number,
          reason: 'Tháng này đã có khoản phải thu nhập tay hoặc từ app cũ',
        });
        continue;
      }
      const r = await this.db.receivable.create({
        data: {
          contractId,
          month: q.month,
          periodFrom,
          periodTo,
          amount: e.total,
          generatedMonth: q.month,
          note: '[nghiệm thu] tự sinh từ biên bản nghiệm thu',
          createdBy: a.user.id,
        },
      });
      await this.audit.append({
        actorUserId: a.user.id,
        action: 'receivable.generate',
        entity: 'receivable',
        entityId: r.id,
        after: { contractId, month: q.month, amount: e.total },
        ip,
      });
      res.created++;
    }
    return res;
  }
}
