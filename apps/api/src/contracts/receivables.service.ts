import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere } from '../scope/scope-where.js';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
export type ReceivableStatus = 'unpaid' | 'partial' | 'paid';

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
  constructor(private readonly audit: AuditService) {}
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
    q: { month?: string; contractId?: string; customerId?: string; status?: ReceivableStatus },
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
    const items = rows.map((r) => this.shape(r)).filter((r) => !q.status || r.status === q.status);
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
}
