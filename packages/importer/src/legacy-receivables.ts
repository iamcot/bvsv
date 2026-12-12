import type { PrismaClient } from '@bvsv/db';
import { parseInserts, type SqlTables } from './legacy-sql.js';

/**
 * Lịch thanh toán của app hợp đồng cũ (C_ThanhToan) → lịch phải thu theo tháng (receivables, quyết định D26).
 * Mỗi dòng cũ là một kỳ thanh toán của hợp đồng (cbPhanLoai 0 = hợp đồng gốc, 1 = phụ lục có IdPhuLuc); đó là
 * số phải thu, không phải tiền đã thu, và app cũ không có số chứng từ nên không tạo phiếu thu.
 * Phụ lục ở BVSV gộp theo kỳ hiệu lực (ngày ký → ngày hết hạn, xem legacy-contracts), nên dòng phụ lục được gắn
 * vào phụ lục có cùng ngày ký; không tìm thấy thì để trống và ghi số phụ lục cũ ở ghi chú.
 * Chạy lại an toàn: `receivables.legacy_id` = IdThanhToan, đã có thì bỏ qua.
 */
export const LEGACY_RECEIVABLE_TABLES = new Set(['C_HopDong', 'C_PhuLuc', 'C_ThanhToan']);

export interface PlannedReceivable {
  legacyId: number;
  contractNumber: string;
  /** Ngày ký phụ lục cũ (để tìm phụ lục BVSV), null = hợp đồng gốc. */
  amendmentSignedOn: string | null;
  amendmentLabel: string | null;
  periodFrom: string;
  periodTo: string;
  amount: number;
}

export interface ReceivablePlan {
  items: PlannedReceivable[];
  skipped: { what: string; count: number }[];
}

const str = (v: unknown): string => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
const day = (v: unknown): string | null => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : null);

export function planLegacyReceivables(t: SqlTables): ReceivablePlan {
  const skipped = new Map<string, number>();
  const skip = (w: string) => skipped.set(w, (skipped.get(w) ?? 0) + 1);
  const contracts = new Map((t.C_HopDong ?? []).map((h) => [h.IdHopDong as number, h]));
  const appendix = new Map((t.C_PhuLuc ?? []).map((p) => [p.IdPhuLuc as number, p]));
  const items: PlannedReceivable[] = [];
  for (const r of t.C_ThanhToan ?? []) {
    const h = contracts.get(r.IdHopDong as number);
    if (!h || !str(h.SoHopDong)) {
      skip('kỳ thanh toán không có hợp đồng');
      continue;
    }
    if (h.IsDelete) {
      skip('kỳ thanh toán của hợp đồng đã xóa');
      continue;
    }
    const from = day(r.dtNgayThanhToanTu);
    const to = day(r.dtNgayThanhToanDen) ?? from;
    const amount = typeof r.SoTien === 'number' ? Math.round(r.SoTien) : null;
    if (!from || !to || to < from) {
      skip('kỳ thanh toán thiếu hoặc sai ngày');
      continue;
    }
    if (amount == null || amount <= 0) {
      skip('kỳ thanh toán 0 đồng');
      continue;
    }
    const isAmendment = r.cbPhanLoai === 1 || r.cbPhanLoai === '1';
    const p = isAmendment ? appendix.get(r.IdPhuLuc as number) : undefined;
    items.push({
      legacyId: r.IdThanhToan as number,
      contractNumber: str(h.SoHopDong).slice(0, 64),
      amendmentSignedOn: p ? day(p.dtNgayKy) : null,
      amendmentLabel: isAmendment ? str(p?.SoPhuLuc) || `phụ lục cũ #${str(r.IdPhuLuc)}` : null,
      periodFrom: from,
      periodTo: to,
      amount,
    });
  }
  return { items, skipped: [...skipped].map(([what, count]) => ({ what, count })) };
}

export const planReceivablesFromScript = (script: string): ReceivablePlan =>
  planLegacyReceivables(parseInserts(script, LEGACY_RECEIVABLE_TABLES));

export interface ReceivableResult {
  dryRun: boolean;
  created: number;
  existing: number;
  amount: number;
  /** Số kỳ gắn được vào phụ lục BVSV. */
  withAmendment: number;
  noContract: string[];
  byYear: Record<string, number>;
}

export async function commitLegacyReceivables(
  prisma: PrismaClient,
  plan: ReceivablePlan,
  opts: { dryRun?: boolean } = {},
): Promise<ReceivableResult> {
  const dry = opts.dryRun ?? false;
  const res: ReceivableResult = {
    dryRun: dry,
    created: 0,
    existing: 0,
    amount: 0,
    withAmendment: 0,
    noContract: [],
    byYear: {},
  };
  const done = new Set(
    (
      await prisma.receivable.findMany({ where: { legacyId: { not: null } }, select: { legacyId: true } })
    ).map((r) => r.legacyId),
  );
  const numbers = [...new Set(plan.items.map((i) => i.contractNumber))];
  const contracts = await prisma.contract.findMany({
    where: { number: { in: numbers } },
    select: { id: true, number: true, amendments: { select: { id: true, effectiveFrom: true } } },
  });
  const byNumber = new Map(contracts.map((c) => [c.number, c]));

  const data = [];
  for (const i of plan.items) {
    if (done.has(i.legacyId)) {
      res.existing++;
      continue;
    }
    const c = byNumber.get(i.contractNumber);
    if (!c) {
      if (!res.noContract.includes(i.contractNumber)) res.noContract.push(i.contractNumber);
      continue;
    }
    const am = i.amendmentSignedOn
      ? c.amendments.find((a) => a.effectiveFrom.toISOString().slice(0, 10) === i.amendmentSignedOn)
      : undefined;
    if (am) res.withAmendment++;
    data.push({
      contractId: c.id,
      amendmentId: am?.id ?? null,
      month: i.periodFrom.slice(0, 7),
      periodFrom: new Date(`${i.periodFrom}T00:00:00.000Z`),
      periodTo: new Date(`${i.periodTo}T00:00:00.000Z`),
      amount: i.amount,
      note: (am || !i.amendmentLabel ? '[cu]' : `[cu] ${i.amendmentLabel}`).slice(0, 300),
      legacyId: i.legacyId,
    });
    res.created++;
    res.amount += i.amount;
    const y = i.periodFrom.slice(0, 4);
    res.byYear[y] = (res.byYear[y] ?? 0) + i.amount;
  }
  if (!dry && data.length) await prisma.receivable.createMany({ data });
  return res;
}
