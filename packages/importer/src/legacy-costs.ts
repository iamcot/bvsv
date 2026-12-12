import type { PrismaClient } from '@bvsv/db';
import { fold } from './normalize.js';
import { parseInserts, type SqlTables } from './legacy-sql.js';

/**
 * Khoản chi của app hợp đồng cũ (C_KhoanChiPhi) → chi phí theo mục tiêu-tháng (site_costs).
 * App cũ ghi chi theo hợp đồng; BVSV ghi theo mục tiêu nên mỗi khoản chia cho các mục tiêu của hợp đồng theo
 * giá trị dòng hợp đồng còn hiệu lực trong tháng chi (phần dư làm tròn dồn vào mục tiêu lớn nhất).
 * Nhóm: đồng phục/trang bị → equipment, còn lại (lương, BHXH, hoa hồng...) → other, nội dung gốc ghi ở ghi chú.
 * Chạy lại an toàn: mỗi dòng mang dấu "[cu:KCP<id>]" ở đầu ghi chú, khoản đã có dấu thì bỏ qua.
 *
 * Lịch thanh toán cũ (C_ThanhToan) không chuyển: đó là lịch phải thu theo hợp đồng (có cả tháng tương lai, không có
 * số chứng từ), còn doanh thu BVSV lấy từ biên bản nghiệm thu theo mục tiêu; chưa có bảng phải thu/thực thu.
 */
export const LEGACY_COST_TABLES = new Set(['C_HopDong', 'C_KhoanChiPhi']);

export interface PlannedCost {
  legacyId: number;
  contractNumber: string;
  /** YYYY-MM-DD */
  date: string;
  month: string;
  content: string;
  category: 'equipment' | 'other';
  amount: number;
  requester: string | null;
}

export interface CostPlan {
  costs: PlannedCost[];
  skipped: { what: string; count: number }[];
}

const str = (v: unknown): string => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

export const costCategory = (content: string): 'equipment' | 'other' =>
  /dong phuc|trang bi|cong cu|thiet bi|quan ao|giay|mu bao hiem|dui cui|bo dam|den pin/.test(fold(content))
    ? 'equipment'
    : 'other';

export function planLegacyCosts(t: SqlTables): CostPlan {
  const skipped = new Map<string, number>();
  const skip = (w: string) => skipped.set(w, (skipped.get(w) ?? 0) + 1);
  const contracts = new Map((t.C_HopDong ?? []).map((h) => [h.IdHopDong as number, h]));
  const costs: PlannedCost[] = [];
  for (const r of t.C_KhoanChiPhi ?? []) {
    const h = contracts.get(r.IdHopDong as number);
    const date = /^\d{4}-\d{2}-\d{2}/.test(str(r.dtNgayChi)) ? str(r.dtNgayChi).slice(0, 10) : null;
    const amount = typeof r.SoTien === 'number' ? Math.round(r.SoTien) : null;
    if (!h || !str(h.SoHopDong)) {
      skip('khoản chi không có hợp đồng');
      continue;
    }
    if (h.IsDelete) {
      skip('khoản chi của hợp đồng đã xóa');
      continue;
    }
    if (!date || !amount || amount <= 0) {
      skip('khoản chi 0 đồng hoặc thiếu ngày');
      continue;
    }
    const content = str(r.NoiDungChi) || 'Khoản chi';
    costs.push({
      legacyId: r.IdKhoanChiPhi as number,
      contractNumber: str(h.SoHopDong).slice(0, 64),
      date,
      month: date.slice(0, 7),
      content,
      category: costCategory(content),
      amount,
      requester: str(r.NguoiDeNghi) || null,
    });
  }
  return { costs, skipped: [...skipped].map(([what, count]) => ({ what, count })) };
}

export const planCostsFromScript = (script: string): CostPlan =>
  planLegacyCosts(parseInserts(script, LEGACY_COST_TABLES));

export const costMarker = (legacyId: number) => `[cu:KCP${legacyId}]`;

/** Chia `amount` theo trọng số, phần dư làm tròn dồn vào phần lớn nhất. Trọng số ≤ 0 bị bỏ. */
export function splitAmount(amount: number, weights: Map<string, number>): Map<string, number> {
  const pos = [...weights].filter(([, w]) => w > 0);
  const total = pos.reduce((s, [, w]) => s + w, 0);
  const out = new Map<string, number>();
  if (!total) return out;
  for (const [k, w] of pos) out.set(k, Math.floor((amount * w) / total));
  const rest = amount - [...out.values()].reduce((s, v) => s + v, 0);
  const top = pos.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  out.set(top, (out.get(top) ?? 0) + rest);
  return out;
}

export interface CostResult {
  dryRun: boolean;
  /** Khoản chi cũ sẽ/đã ghi. */
  created: number;
  /** Số dòng site_costs (một khoản có thể chia nhiều mục tiêu). */
  rows: number;
  amount: number;
  existing: number;
  noContract: string[];
  noLines: string[];
  byCategory: Record<string, number>;
}

export async function commitLegacyCosts(
  prisma: PrismaClient,
  plan: CostPlan,
  opts: { dryRun?: boolean } = {},
): Promise<CostResult> {
  const dry = opts.dryRun ?? false;
  const res: CostResult = {
    dryRun: dry,
    created: 0,
    rows: 0,
    amount: 0,
    existing: 0,
    noContract: [],
    noLines: [],
    byCategory: {},
  };
  const done = new Set(
    (
      await prisma.siteCost.findMany({ where: { note: { startsWith: '[cu:KCP' } }, select: { note: true } })
    ).map((c) => /^\[cu:KCP(\d+)\]/.exec(c.note ?? '')?.[1]),
  );
  const numbers = [...new Set(plan.costs.map((c) => c.contractNumber))];
  const contracts = await prisma.contract.findMany({
    where: { number: { in: numbers } },
    select: {
      number: true,
      lines: { select: { siteId: true, quantity: true, unitPrice: true, fromDate: true, toDate: true } },
    },
  });
  const byNumber = new Map(contracts.map((c) => [c.number, c.lines]));

  for (const c of plan.costs) {
    if (done.has(String(c.legacyId))) {
      res.existing++;
      continue;
    }
    const lines = byNumber.get(c.contractNumber);
    if (!lines) {
      if (!res.noContract.includes(c.contractNumber)) res.noContract.push(c.contractNumber);
      continue;
    }
    const first = new Date(`${c.month}-01T00:00:00.000Z`);
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
    const weigh = (only: boolean) => {
      const w = new Map<string, number>();
      for (const l of lines) {
        if (only && (l.fromDate > last || (l.toDate && l.toDate < first))) continue;
        w.set(l.siteId, (w.get(l.siteId) ?? 0) + l.quantity * Number(l.unitPrice));
      }
      return w;
    };
    let parts = splitAmount(c.amount, weigh(true));
    if (!parts.size) parts = splitAmount(c.amount, weigh(false));
    if (!parts.size) {
      if (!res.noLines.includes(c.contractNumber)) res.noLines.push(c.contractNumber);
      continue;
    }
    const n = parts.size;
    const rows = [...parts].map(([siteId, amount], i) => ({
      siteId,
      month: c.month,
      category: c.category,
      amount,
      note: [
        costMarker(c.legacyId),
        c.content,
        `HĐ ${c.contractNumber}`,
        `ngày chi ${c.date.split('-').reverse().join('/')}`,
        c.requester ? `đề nghị: ${c.requester}` : '',
        n > 1 ? `phần ${i + 1}/${n} theo giá trị dòng HĐ` : '',
      ]
        .filter(Boolean)
        .join('; ')
        .slice(0, 300),
    }));
    if (!dry) await prisma.siteCost.createMany({ data: rows });
    res.created++;
    res.rows += rows.length;
    res.amount += c.amount;
    res.byCategory[c.category] = (res.byCategory[c.category] ?? 0) + c.amount;
  }
  return res;
}
