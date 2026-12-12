import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AMENDMENT_KIND_LABEL,
  CONTRACT_STATUS_LABEL,
  contractValueOn,
  daysBetween,
  displayStatus,
  lineActiveOn,
  workDateOf,
  type ContractLineLite,
} from '@bvsv/shared';
import ExcelJS from 'exceljs';
import { fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { contractWhere } from '../scope/scope-where.js';

export const REPORT_TYPES = ['expiring', 'by-customer', 'by-branch', 'all', 'guards', 'amendments'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export interface ReportColumn {
  key: string;
  label: string;
  type?: 'text' | 'money' | 'int' | 'date';
}
export interface Report {
  type: ReportType;
  title: string;
  date: string;
  columns: ReportColumn[];
  rows: Record<string, string | number | null>[];
}
export interface ReportQuery {
  date?: string;
  from?: string;
  to?: string;
  withinDays?: number;
  customerId?: string;
  orgUnitId?: string;
}

const today = () => workDateOf(new Date());
const lite = (l: {
  id: string;
  quantity: number;
  unitPrice: { toString(): string };
  fromDate: Date;
  toDate: Date | null;
  closedFrom: Date | null;
}): ContractLineLite => ({
  id: l.id,
  quantity: l.quantity,
  unitPrice: Number(l.unitPrice.toString()),
  fromDate: fromDate(l.fromDate) as string,
  toDate: fromDate(l.toDate),
  closedFrom: fromDate(l.closedFrom),
});

/**
 * Báo cáo hợp đồng thay các báo cáo của app cũ (hết hạn, theo khách hàng, tất cả hợp đồng, số lượng bảo vệ)
 * cộng theo chi nhánh phụ trách và phụ lục. Mọi báo cáo đi qua phạm vi chi nhánh, trả bảng chung để xuất Excel.
 * Giá trị là tiền một tháng chưa VAT, tính tại ngày báo cáo. Chưa có doanh thu thực thu (C5).
 */
@Injectable()
export class ContractReportsService {
  private get db() {
    return getPrisma();
  }

  private async contracts(a: AuthContext, q: ReportQuery) {
    return this.db.contract.findMany({
      where: {
        AND: [
          contractWhere(a.scope),
          q.customerId ? { customerId: q.customerId } : {},
          q.orgUnitId ? { orgUnitId: q.orgUnitId } : {},
        ],
      },
      orderBy: [{ endDate: 'asc' }, { number: 'asc' }],
      include: {
        customer: { select: { id: true, code: true, name: true } },
        customerBranch: { select: { name: true } },
        orgUnit: { select: { id: true, name: true } },
        lines: true,
        amendments: true,
      },
    });
  }

  async run(a: AuthContext, type: ReportType, q: ReportQuery): Promise<Report> {
    const date = q.date ?? today();
    switch (type) {
      case 'expiring':
        return this.expiring(a, q, date);
      case 'by-customer':
        return this.group(a, q, date, 'customer');
      case 'by-branch':
        return this.group(a, q, date, 'branch');
      case 'all':
        return this.all(a, q, date);
      case 'guards':
        return this.guards(a, q, date);
      case 'amendments':
        return this.amendments(a, q, date);
      default:
        throw new BadRequestException('Báo cáo không tồn tại');
    }
  }

  private base(c: Awaited<ReturnType<ContractReportsService['contracts']>>[number], date: string) {
    const end = fromDate(c.endDate) as string;
    const v = contractValueOn(c.lines.map(lite), end, date, Number(c.vatPercent));
    return {
      end,
      value: v,
      status: displayStatus(c.status, end, date),
    };
  }

  private async expiring(a: AuthContext, q: ReportQuery, date: string): Promise<Report> {
    const within = q.withinDays ?? 90;
    const rows = [];
    for (const c of await this.contracts(a, q)) {
      if (c.status !== 'active') continue;
      const b = this.base(c, date);
      const left = daysBetween(date, b.end);
      if (left > within) continue;
      rows.push({
        number: c.number,
        customer: c.customer.name,
        branch: c.customerBranch?.name ?? null,
        unit: c.orgUnit.name,
        end: b.end,
        daysLeft: left,
        status: CONTRACT_STATUS_LABEL[b.status],
        monthly: b.value.monthlyExVat,
      });
    }
    rows.sort((x, y) => (x.daysLeft as number) - (y.daysLeft as number));
    return {
      type: 'expiring',
      title: `Hợp đồng hết hạn hoặc sắp hết hạn trong ${within} ngày`,
      date,
      columns: [
        { key: 'number', label: 'Số hợp đồng' },
        { key: 'customer', label: 'Khách hàng' },
        { key: 'branch', label: 'Chi nhánh khách' },
        { key: 'unit', label: 'Chi nhánh phụ trách' },
        { key: 'end', label: 'Hết hạn', type: 'date' },
        { key: 'daysLeft', label: 'Còn (ngày)', type: 'int' },
        { key: 'status', label: 'Trạng thái' },
        { key: 'monthly', label: 'Giá trị/tháng (chưa VAT)', type: 'money' },
      ],
      rows,
    };
  }

  private async group(
    a: AuthContext,
    q: ReportQuery,
    date: string,
    by: 'customer' | 'branch',
  ): Promise<Report> {
    const groups = new Map<
      string,
      { name: string; contracts: number; sites: Set<string>; qty: number; exVat: number; total: number }
    >();
    for (const c of await this.contracts(a, q)) {
      if (c.status !== 'active') continue;
      const b = this.base(c, date);
      if (date > b.end || date < (fromDate(c.startDate) as string)) continue;
      const key = by === 'customer' ? c.customer.id : c.orgUnit.id;
      const g = groups.get(key) ?? {
        name: by === 'customer' ? c.customer.name : c.orgUnit.name,
        contracts: 0,
        sites: new Set<string>(),
        qty: 0,
        exVat: 0,
        total: 0,
      };
      g.contracts++;
      for (const l of c.lines) if (lineActiveOn(lite(l), b.end, date)) g.sites.add(l.siteId);
      g.qty += b.value.quantity;
      g.exVat += b.value.monthlyExVat;
      g.total += b.value.monthlyTotal;
      groups.set(key, g);
    }
    const rows = [...groups.values()]
      .sort((x, y) => y.exVat - x.exVat)
      .map((g) => ({
        name: g.name,
        contracts: g.contracts,
        sites: g.sites.size,
        qty: g.qty,
        exVat: g.exVat,
        total: g.total,
      }));
    return {
      type: by === 'customer' ? 'by-customer' : 'by-branch',
      title:
        by === 'customer'
          ? 'Hợp đồng đang hiệu lực theo khách hàng'
          : 'Hợp đồng đang hiệu lực theo chi nhánh phụ trách',
      date,
      columns: [
        { key: 'name', label: by === 'customer' ? 'Khách hàng' : 'Chi nhánh phụ trách' },
        { key: 'contracts', label: 'Số hợp đồng', type: 'int' },
        { key: 'sites', label: 'Số mục tiêu', type: 'int' },
        { key: 'qty', label: 'Số vị trí bảo vệ', type: 'int' },
        { key: 'exVat', label: 'Giá trị/tháng (chưa VAT)', type: 'money' },
        { key: 'total', label: 'Giá trị/tháng (gồm VAT)', type: 'money' },
      ],
      rows,
    };
  }

  private async all(a: AuthContext, q: ReportQuery, date: string): Promise<Report> {
    const rows = (await this.contracts(a, q)).map((c) => {
      const b = this.base(c, date);
      return {
        number: c.number,
        customer: c.customer.name,
        branch: c.customerBranch?.name ?? null,
        unit: c.orgUnit.name,
        status: CONTRACT_STATUS_LABEL[b.status],
        start: fromDate(c.startDate),
        end: b.end,
        qty: b.value.quantity,
        exVat: b.value.monthlyExVat,
        vat: b.value.monthlyVat,
        total: b.value.monthlyTotal,
        amendments: c.amendments.length,
      };
    });
    return {
      type: 'all',
      title: 'Tất cả hợp đồng',
      date,
      columns: [
        { key: 'number', label: 'Số hợp đồng' },
        { key: 'customer', label: 'Khách hàng' },
        { key: 'branch', label: 'Chi nhánh khách' },
        { key: 'unit', label: 'Chi nhánh phụ trách' },
        { key: 'status', label: 'Trạng thái' },
        { key: 'start', label: 'Từ ngày', type: 'date' },
        { key: 'end', label: 'Đến ngày', type: 'date' },
        { key: 'qty', label: 'Số vị trí', type: 'int' },
        { key: 'exVat', label: 'Giá trị/tháng (chưa VAT)', type: 'money' },
        { key: 'vat', label: 'VAT', type: 'money' },
        { key: 'total', label: 'Gồm VAT', type: 'money' },
        { key: 'amendments', label: 'Số phụ lục', type: 'int' },
      ],
      rows,
    };
  }

  /** Số bảo vệ theo hợp đồng so với số đã xếp ca trong ngày (cùng vị trí gác và ca). */
  private async guards(a: AuthContext, q: ReportQuery, date: string): Promise<Report> {
    const contracts = (await this.contracts(a, q)).filter((c) => c.status === 'active');
    const siteIds = [...new Set(contracts.flatMap((c) => c.lines.map((l) => l.siteId)))];
    const [sites, posts, shifts, roster] = await Promise.all([
      this.db.site.findMany({ where: { id: { in: siteIds } }, select: { id: true, code: true, name: true } }),
      this.db.post.findMany({ where: { siteId: { in: siteIds } }, select: { id: true, name: true } }),
      this.db.shiftTemplate.findMany({ select: { id: true, name: true } }),
      this.db.rosterEntry.groupBy({
        by: ['postId', 'shiftTemplateId'],
        where: { siteId: { in: siteIds }, workDate: toDate(date), status: 'planned' },
        _count: { _all: true },
      }),
    ]);
    const siteName = new Map(sites.map((s) => [s.id, `${s.code} · ${s.name}`]));
    const postName = new Map(posts.map((p) => [p.id, p.name]));
    const shiftName = new Map(shifts.map((s) => [s.id, s.name]));
    const rostered = new Map(roster.map((r) => [`${r.postId}|${r.shiftTemplateId}`, r._count._all]));
    const rows = [];
    for (const c of contracts) {
      const end = fromDate(c.endDate) as string;
      for (const l of c.lines) {
        if (!lineActiveOn(lite(l), end, date)) continue;
        const have =
          l.postId && l.shiftTemplateId ? (rostered.get(`${l.postId}|${l.shiftTemplateId}`) ?? 0) : null;
        rows.push({
          contract: c.number,
          customer: c.customer.name,
          site: siteName.get(l.siteId) ?? '',
          position: l.postId ? (postName.get(l.postId) ?? l.positionName) : l.positionName,
          shift: l.shiftTemplateId ? (shiftName.get(l.shiftTemplateId) ?? null) : null,
          required: l.quantity,
          rostered: have,
          diff: have == null ? null : have - l.quantity,
        });
      }
    }
    return {
      type: 'guards',
      title: 'Số lượng bảo vệ theo hợp đồng so với quân số đã xếp ca',
      date,
      columns: [
        { key: 'contract', label: 'Số hợp đồng' },
        { key: 'customer', label: 'Khách hàng' },
        { key: 'site', label: 'Mục tiêu' },
        { key: 'position', label: 'Vị trí' },
        { key: 'shift', label: 'Ca' },
        { key: 'required', label: 'Theo hợp đồng', type: 'int' },
        { key: 'rostered', label: 'Đã xếp ca', type: 'int' },
        { key: 'diff', label: 'Chênh', type: 'int' },
      ],
      rows,
    };
  }

  private async amendments(a: AuthContext, q: ReportQuery, date: string): Promise<Report> {
    const from = q.from ?? `${date.slice(0, 4)}-01-01`;
    const to = q.to ?? date;
    const rows = [];
    for (const c of await this.contracts(a, q)) {
      const end = fromDate(c.endDate) as string;
      for (const m of c.amendments) {
        const eff = fromDate(m.effectiveFrom) as string;
        if (eff < from || eff > to) continue;
        const prev = new Date(Date.parse(`${eff}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);
        const before = contractValueOn(c.lines.map(lite), end, prev, 0).monthlyExVat;
        const after = contractValueOn(c.lines.map(lite), end, eff, 0).monthlyExVat;
        rows.push({
          contract: c.number,
          customer: c.customer.name,
          number: m.number,
          kind: AMENDMENT_KIND_LABEL[m.kind],
          effective: eff,
          signed: fromDate(m.signedOn),
          newEnd: fromDate(m.newEndDate),
          before,
          after,
          delta: after - before,
          note: m.note,
        });
      }
    }
    rows.sort((x, y) => String(x.effective).localeCompare(String(y.effective)));
    return {
      type: 'amendments',
      title: 'Phụ lục và biến động giá trị hợp đồng',
      date,
      columns: [
        { key: 'contract', label: 'Số hợp đồng' },
        { key: 'customer', label: 'Khách hàng' },
        { key: 'number', label: 'Số phụ lục' },
        { key: 'kind', label: 'Loại' },
        { key: 'effective', label: 'Hiệu lực từ', type: 'date' },
        { key: 'signed', label: 'Ngày ký', type: 'date' },
        { key: 'newEnd', label: 'Hết hạn mới', type: 'date' },
        { key: 'before', label: 'Giá trị/tháng trước', type: 'money' },
        { key: 'after', label: 'Giá trị/tháng sau', type: 'money' },
        { key: 'delta', label: 'Chênh', type: 'money' },
        { key: 'note', label: 'Ghi chú' },
      ],
      rows,
    };
  }

  async toXlsx(r: Report): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(r.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
    ws.addRow([r.title]).font = { bold: true, size: 14 };
    ws.addRow([`Tính tại ngày ${r.date.slice(8, 10)}/${r.date.slice(5, 7)}/${r.date.slice(0, 4)}`]);
    ws.addRow([]);
    const head = ws.addRow(r.columns.map((c) => c.label));
    head.font = { bold: true };
    head.eachCell((cell) => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F4FF' } };
    });
    for (const row of r.rows) {
      const added = ws.addRow(
        r.columns.map((c) => {
          const v = row[c.key] ?? null;
          if (c.type === 'date' && typeof v === 'string' && v.length === 10)
            return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}`;
          return v;
        }),
      );
      r.columns.forEach((c, i) => {
        if (c.type === 'money') added.getCell(i + 1).numFmt = '#,##0';
      });
    }
    r.columns.forEach((c, i) => {
      ws.getColumn(i + 1).width = Math.max(12, Math.min(40, c.label.length + 4));
    });
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
}
