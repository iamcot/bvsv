import { BadRequestException, Injectable } from '@nestjs/common';
import { SCHEDULE_WEEKDAYS, lineActiveOn, vnInstant, type ContractLineLite } from '@bvsv/shared';
import { fromDate, toDate } from '../common/http.js';
import { FinanceService, monthsBetween } from '../payroll/finance.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { ExtraReportsService, type Filter } from './extra-reports.service.js';
import {
  addDay,
  eachDay,
  mergeCompare,
  pct,
  previousRange,
  round1,
  totalsOf,
  type TableColumn,
  type TableResult,
  type TableRow,
} from './report-tables.js';

export interface TableQuery extends Filter {
  from: string;
  to: string;
  compare?: boolean;
}

interface Def {
  title: string;
  group: string;
  description: string;
  columns: TableColumn[];
  note?: string;
  run: (a: AuthContext, q: Filter & { from: string; to: string }) => Promise<TableRow[]>;
}

const REVENUE_COST_COLUMNS: TableColumn[] = [
  { key: 'site', label: 'Mục tiêu', type: 'text' },
  { key: 'customer', label: 'Khách hàng', type: 'text' },
  { key: 'unit', label: 'Chi nhánh', type: 'text' },
  { key: 'revenue', label: 'Doanh thu', type: 'int', compare: true, sum: true },
  { key: 'salary', label: 'Lương', type: 'int', sum: true },
  { key: 'allowance', label: 'Phụ cấp', type: 'int', sum: true },
  { key: 'insurance', label: 'Bảo hiểm DN', type: 'int', sum: true },
  { key: 'other', label: 'Trang bị, quản lý, văn phòng, khác', type: 'int', sum: true },
  { key: 'cost', label: 'Tổng chi phí', type: 'int', compare: true, sum: true },
  { key: 'profit', label: 'Lợi nhuận', type: 'int', compare: true, sum: true },
  { key: 'marginPct', label: 'Biên lợi nhuận (%)', type: 'pct', compare: true },
];

/** Mục chưa có dữ liệu nguồn: hiện "Sắp có" trên giao diện, không chạy được. */
export const COMING_SOON = [
  {
    type: 'quality',
    title: 'Báo cáo chất lượng dịch vụ',
    reason: 'Chờ nhóm Kiểm soát chất lượng (kiểm tra mục tiêu, phản ánh, sự cố — D4).',
  },
] as const;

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

const REASON_LABEL: Record<string, string> = {
  resigned: 'Xin nghỉ',
  abandoned: 'Bỏ việc',
  terminated: 'Chấm dứt HĐLĐ',
  contract_end: 'Hết hợp đồng',
};

/**
 * Các báo cáo bắt buộc của đề án còn thiếu (D6). Chỉ đọc dữ liệu, mọi báo cáo đi qua phạm vi quyền,
 * cùng một khuôn bảng để lọc, so sánh với kỳ trước, xuất Excel và in PDF.
 */
@Injectable()
export class ReportTablesService {
  constructor(
    private readonly extra: ExtraReportsService,
    private readonly fin: FinanceService,
  ) {}
  private get db() {
    return getPrisma();
  }

  readonly defs: Record<string, Def> = {
    'revenue-cost': {
      title: 'Báo cáo doanh thu, chi phí',
      group: 'Tài chính',
      description:
        'Doanh thu nghiệm thu, chi phí nhân công (lương, phụ cấp, bảo hiểm), trang bị, quản lý và lợi nhuận theo từng mục tiêu.',
      note: 'Tính theo tháng chạm khoảng ngày đã chọn. Doanh thu = biên bản nghiệm thu đã duyệt trở lên, chưa VAT. Lương, phụ cấp, bảo hiểm lấy từ bảng lương (cả bảng nháp) chia theo giờ công tại mục tiêu; thuế TNCN chưa tính. Quyền xem: payroll.read.',
      columns: REVENUE_COST_COLUMNS,
      run: async (a, q) => {
        this.fin.assertRead(a);
        return (await this.fin.bySite(a, monthsBetween(q.from, q.to), q)).map((r) => ({
          key: r.siteId,
          site: r.siteName,
          customer: r.customerName,
          unit: r.orgUnitName,
          revenue: r.revenue,
          salary: r.costs.salary,
          allowance: r.costs.allowance,
          insurance: r.costs.insurance,
          other: r.costs.equipment + r.costs.management + r.costs.office + r.costs.other,
          cost: r.cost,
          profit: r.profit,
          marginPct: r.margin === null ? null : round1(r.margin * 100),
        }));
      },
    },
    'contract-efficiency': {
      title: 'Báo cáo hiệu quả hợp đồng',
      group: 'Tài chính',
      description:
        'Doanh thu, chi phí và lợi nhuận quản trị của từng hợp đồng; hợp đồng lỗ hoặc biên mỏng nằm ở đầu để xem xét.',
      note: 'Chi phí của mục tiêu chia cho các hợp đồng theo tỷ lệ doanh thu nghiệm thu. Quyền xem: payroll.read.',
      columns: [
        { key: 'number', label: 'Số hợp đồng', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'unit', label: 'Chi nhánh', type: 'text' },
        { key: 'sites', label: 'Mục tiêu', type: 'int', sum: true },
        { key: 'revenue', label: 'Doanh thu', type: 'int', compare: true, sum: true },
        { key: 'cost', label: 'Chi phí', type: 'int', compare: true, sum: true },
        { key: 'profit', label: 'Lợi nhuận', type: 'int', compare: true, sum: true },
        { key: 'marginPct', label: 'Biên lợi nhuận (%)', type: 'pct', compare: true },
      ],
      run: async (a, q) => {
        this.fin.assertRead(a);
        return (await this.fin.byContract(a, monthsBetween(q.from, q.to), q))
          .sort((x, y) => (x.margin ?? 9) - (y.margin ?? 9))
          .map((r) => ({
            key: r.contractId,
            number: r.number,
            customer: r.customerName,
            unit: r.orgUnitName,
            sites: r.sites,
            revenue: r.revenue,
            cost: r.cost,
            profit: r.profit,
            marginPct: r.margin === null ? null : round1(r.margin * 100),
          }));
      },
    },
    recruitment: {
      title: 'Báo cáo tuyển dụng',
      group: 'Nhân sự',
      description: 'Số người vào làm, nghỉ việc (theo lý do) và tăng giảm ròng theo đơn vị.',
      columns: [
        { key: 'unit', label: 'Đơn vị', type: 'text' },
        { key: 'hired', label: 'Tuyển mới', type: 'int', compare: true, sum: true },
        { key: 'left', label: 'Nghỉ việc', type: 'int', compare: true, sum: true },
        { key: 'net', label: 'Tăng/giảm ròng', type: 'int', compare: true, sum: true },
        { key: 'resigned', label: REASON_LABEL.resigned as string, type: 'int', sum: true },
        { key: 'abandoned', label: REASON_LABEL.abandoned as string, type: 'int', sum: true },
        { key: 'terminated', label: REASON_LABEL.terminated as string, type: 'int', sum: true },
        { key: 'contract_end', label: REASON_LABEL.contract_end as string, type: 'int', sum: true },
      ],
      run: (a, q) => this.recruitment(a, q),
    },
    'site-stability': {
      title: 'Báo cáo ổn định nhân sự theo mục tiêu',
      group: 'Nhân sự',
      description:
        'Mỗi mục tiêu có bao nhiêu bảo vệ, bao nhiêu người mới, bao nhiêu người ngừng, tỷ lệ công do người gác đều.',
      note: 'Người gác đều = đi làm ít nhất một nửa số ngày có chấm công tại mục tiêu trong kỳ. Ổn định = công của nhóm này / tổng công.',
      columns: [
        { key: 'site', label: 'Mục tiêu', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'guards', label: 'Số bảo vệ', type: 'int', compare: true, sum: true },
        { key: 'newGuards', label: 'Người mới', type: 'int', sum: true },
        { key: 'leftGuards', label: 'Người ngừng', type: 'int', sum: true },
        { key: 'guardDays', label: 'Lượt công', type: 'int', compare: true, sum: true },
        { key: 'avgDays', label: 'Công/người', type: 'dec' },
        { key: 'stablePct', label: 'Ổn định (%)', type: 'pct', compare: true },
      ],
      run: (a, q) => this.siteStability(a, q),
    },
    overtime: {
      title: 'Báo cáo giờ làm thêm',
      group: 'Chấm công',
      description: 'Giờ làm vượt giờ ca (giờ tính công của mẫu ca) theo từng bảo vệ.',
      note: 'Giờ làm thêm = giờ làm thực tế trừ giờ tính công của ca, chỉ cộng các ngày vượt. Giờ làm thực tế lấy từ công ngày.',
      columns: [
        { key: 'name', label: 'Họ tên', type: 'text' },
        { key: 'unit', label: 'Đơn vị', type: 'text' },
        { key: 'shifts', label: 'Số ca', type: 'int', sum: true },
        { key: 'otShifts', label: 'Ca vượt giờ', type: 'int', compare: true, sum: true },
        { key: 'workedHours', label: 'Giờ làm', type: 'dec', sum: true },
        { key: 'otHours', label: 'Giờ làm thêm', type: 'dec', compare: true, sum: true },
        { key: 'nightHours', label: 'Giờ đêm', type: 'dec', sum: true },
      ],
      run: (a, q) => this.overtime(a, q),
    },
    'contract-vs-actual': {
      title: 'Báo cáo chênh lệch công hợp đồng và thực tế',
      group: 'Hợp đồng',
      description:
        'So số công theo hợp đồng (số vị trí × ngày hiệu lực × công của ca) với công chấm thực tế tại từng mục tiêu.',
      note: 'Công hợp đồng chỉ tính ngày hợp đồng hiệu lực và đúng lịch dịch vụ (24/24 mọi ngày, hành chính thứ Hai–thứ Sáu); chưa trừ ngày lễ. Dòng chưa chọn mẫu ca quy đổi theo giờ dịch vụ/8.',
      columns: [
        { key: 'site', label: 'Mục tiêu', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'contractUnits', label: 'Công hợp đồng', type: 'dec', compare: true, sum: true },
        { key: 'actualUnits', label: 'Công thực tế', type: 'dec', compare: true, sum: true },
        { key: 'diff', label: 'Chênh lệch', type: 'dec', compare: true, sum: true },
        { key: 'ratio', label: 'Thực tế / HĐ (%)', type: 'pct' },
      ],
      run: (a, q) => this.contractVsActual(a, q),
    },
    'method-rate': {
      title: 'Báo cáo tỷ lệ phương thức chấm công theo cán bộ',
      group: 'Chấm công',
      description:
        'Mỗi cán bộ chấm bằng khuôn mặt, QR, chọn tay, chấm hộ từ xa bao nhiêu lượt; cán bộ chọn tay nhiều đáng chú ý.',
      columns: [
        { key: 'officer', label: 'Cán bộ chấm', type: 'text' },
        { key: 'total', label: 'Tổng lượt', type: 'int', compare: true, sum: true },
        { key: 'face', label: 'Khuôn mặt', type: 'int', sum: true },
        { key: 'qr', label: 'QR', type: 'int', sum: true },
        { key: 'manual', label: 'Chọn tay', type: 'int', sum: true },
        { key: 'remote', label: 'Chấm hộ từ xa', type: 'int', sum: true },
        { key: 'manualPct', label: 'Chọn tay (%)', type: 'pct', compare: true },
        { key: 'remotePct', label: 'Từ xa (%)', type: 'pct' },
      ],
      run: (a, q) => this.methodRate(a, q),
    },
  };

  catalog() {
    return {
      reports: Object.entries(this.defs).map(([type, d]) => ({
        type,
        title: d.title,
        group: d.group,
        description: d.description,
      })),
      comingSoon: COMING_SOON,
    };
  }

  async run(a: AuthContext, type: string, q: TableQuery): Promise<TableResult> {
    const def = this.defs[type];
    if (!def) throw new BadRequestException('Báo cáo không tồn tại');
    this.extra.assertAccess(a);
    this.extra.range(q.from, q.to);
    const cur = await def.run(a, q);
    let rows = cur;
    let compare: TableResult['compare'] = null;
    if (q.compare) {
      compare = previousRange(q.from, q.to);
      rows = mergeCompare(def.columns, cur, await def.run(a, { ...q, ...compare }));
    }
    return {
      type,
      title: def.title,
      note: def.note,
      from: q.from,
      to: q.to,
      compare,
      columns: def.columns,
      rows,
      totals: totalsOf(def.columns, rows),
    };
  }

  // ---- Tuyển dụng ----------------------------------------------------------
  private async recruitment(a: AuthContext, q: Filter & { from: string; to: string }): Promise<TableRow[]> {
    const { where } = await this.extra.employeeIdsInUnit(a, q.orgUnitId);
    const range = { gte: toDate(q.from), lte: toDate(q.to) };
    const periods = await this.db.employmentPeriod.findMany({
      where: { employee: where, OR: [{ startDate: range }, { endDate: range }] },
      select: {
        startDate: true,
        endDate: true,
        endReason: true,
        employee: { select: { orgUnit: { select: { id: true, name: true } } } },
      },
    });
    const by = new Map<string, TableRow>();
    const row = (u: { id: string; name: string }) => {
      let r = by.get(u.id);
      if (!r) {
        r = {
          key: u.id,
          unit: u.name,
          hired: 0,
          left: 0,
          net: 0,
          resigned: 0,
          abandoned: 0,
          terminated: 0,
          contract_end: 0,
        };
        by.set(u.id, r);
      }
      return r;
    };
    const inRange = (d: Date | null) => !!d && d >= range.gte && d <= range.lte;
    for (const p of periods) {
      const r = row(p.employee.orgUnit);
      if (inRange(p.startDate)) r.hired = (r.hired as number) + 1;
      if (inRange(p.endDate)) {
        r.left = (r.left as number) + 1;
        const k = p.endReason ?? 'resigned';
        r[k] = ((r[k] as number) ?? 0) + 1;
      }
    }
    for (const r of by.values()) r.net = (r.hired as number) - (r.left as number);
    return [...by.values()].sort(
      (x, y) =>
        (y.hired as number) - (x.hired as number) || String(x.unit).localeCompare(String(y.unit), 'vi'),
    );
  }

  // ---- Ổn định nhân sự theo mục tiêu --------------------------------------
  private async siteStability(a: AuthContext, q: Filter & { from: string; to: string }): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    const siteIds = sites.map((s) => s.id);
    if (!siteIds.length) return [];
    const prev = previousRange(q.from, q.to);
    const [cur, before, prevWin] = await Promise.all([
      this.db.attendanceDay.findMany({
        where: {
          siteId: { in: siteIds },
          workDate: { gte: toDate(q.from), lte: toDate(q.to) },
          inAt: { not: null },
        },
        select: { siteId: true, employeeId: true, workDate: true },
      }),
      this.db.attendanceDay.findMany({
        where: { siteId: { in: siteIds }, workDate: { lt: toDate(q.from) }, inAt: { not: null } },
        select: { siteId: true, employeeId: true },
        distinct: ['siteId', 'employeeId'],
      }),
      this.db.attendanceDay.findMany({
        where: {
          siteId: { in: siteIds },
          workDate: { gte: toDate(prev.from), lte: toDate(prev.to) },
          inAt: { not: null },
        },
        select: { siteId: true, employeeId: true },
        distinct: ['siteId', 'employeeId'],
      }),
    ]);
    const seenBefore = new Set(before.map((x) => `${x.siteId}|${x.employeeId}`));
    const rows: TableRow[] = [];
    for (const s of sites) {
      const mine = cur.filter((x) => x.siteId === s.id);
      if (!mine.length && !prevWin.some((x) => x.siteId === s.id)) continue;
      const perGuard = new Map<string, Set<string>>();
      const dates = new Set<string>();
      for (const x of mine) {
        const d = fromDate(x.workDate) as string;
        dates.add(d);
        perGuard.set(x.employeeId, (perGuard.get(x.employeeId) ?? new Set()).add(d));
      }
      const need = Math.ceil(dates.size / 2);
      let total = 0;
      let regular = 0;
      let fresh = 0;
      for (const [emp, days] of perGuard) {
        total += days.size;
        if (days.size >= need) regular += days.size;
        if (!seenBefore.has(`${s.id}|${emp}`)) fresh++;
      }
      const left = prevWin.filter((x) => x.siteId === s.id && !perGuard.has(x.employeeId)).length;
      rows.push({
        key: s.id,
        site: s.name,
        customer: s.customer.name,
        guards: perGuard.size,
        newGuards: fresh,
        leftGuards: left,
        guardDays: total,
        avgDays: perGuard.size ? round1(total / perGuard.size) : 0,
        stablePct: pct(regular, total),
      });
    }
    return rows.sort(
      (x, y) =>
        Number(x.stablePct ?? 101) - Number(y.stablePct ?? 101) ||
        String(x.site).localeCompare(String(y.site), 'vi'),
    );
  }

  // ---- Giờ làm thêm --------------------------------------------------------
  private async overtime(a: AuthContext, q: Filter & { from: string; to: string }): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    if (!sites.length) return [];
    const days = await this.db.attendanceDay.findMany({
      where: {
        siteId: { in: sites.map((s) => s.id) },
        workDate: { gte: toDate(q.from), lte: toDate(q.to) },
        workedMinutes: { gt: 0 },
      },
      select: {
        employeeId: true,
        workedMinutes: true,
        nightMinutes: true,
        shiftTemplate: { select: { paidHours: true } },
        employee: { select: { person: { select: { fullName: true } }, orgUnit: { select: { name: true } } } },
      },
    });
    const by = new Map<
      string,
      { name: string; unit: string; shifts: number; ot: number; otMin: number; worked: number; night: number }
    >();
    for (const d of days) {
      const e = by.get(d.employeeId) ?? {
        name: d.employee.person.fullName,
        unit: d.employee.orgUnit.name,
        shifts: 0,
        ot: 0,
        otMin: 0,
        worked: 0,
        night: 0,
      };
      const over = d.workedMinutes - Math.round(Number(d.shiftTemplate.paidHours.toString()) * 60);
      e.shifts++;
      e.worked += d.workedMinutes;
      e.night += d.nightMinutes;
      if (over > 0) {
        e.ot++;
        e.otMin += over;
      }
      by.set(d.employeeId, e);
    }
    const h = (m: number) => Math.round((m / 60) * 100) / 100;
    return [...by.entries()]
      .filter(([, e]) => e.otMin > 0)
      .map(([key, e]) => ({
        key,
        name: e.name,
        unit: e.unit,
        shifts: e.shifts,
        otShifts: e.ot,
        workedHours: h(e.worked),
        otHours: h(e.otMin),
        nightHours: h(e.night),
      }))
      .sort((x, y) => y.otHours - x.otHours || x.name.localeCompare(y.name, 'vi'));
  }

  // ---- Chênh lệch công hợp đồng và thực tế --------------------------------
  private async contractVsActual(
    a: AuthContext,
    q: Filter & { from: string; to: string },
  ): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    const siteIds = sites.map((s) => s.id);
    if (!siteIds.length) return [];
    const [lines, actual] = await Promise.all([
      this.db.contractLine.findMany({
        where: {
          siteId: { in: siteIds },
          contract: { status: { in: ['active', 'expired', 'terminated'] } },
          fromDate: { lte: toDate(q.to) },
        },
        select: {
          id: true,
          siteId: true,
          quantity: true,
          unitPrice: true,
          fromDate: true,
          toDate: true,
          closedFrom: true,
          contract: { select: { endDate: true } },
          serviceType: { select: { schedule: true, hoursPerDay: true } },
          shiftTemplateId: true,
        },
      }),
      this.db.attendanceDay.groupBy({
        by: ['siteId'],
        where: { siteId: { in: siteIds }, workDate: { gte: toDate(q.from), lte: toDate(q.to) } },
        _sum: { workUnits: true },
      }),
    ]);
    const shiftUnits = new Map(
      (await this.db.shiftTemplate.findMany({ select: { id: true, workUnits: true } })).map((s) => [
        s.id,
        Number(s.workUnits.toString()),
      ]),
    );
    const days = eachDay(q.from, q.to);
    const contract = new Map<string, number>();
    for (const l of lines) {
      const end = fromDate(l.contract.endDate) as string;
      const unit = l.shiftTemplateId
        ? (shiftUnits.get(l.shiftTemplateId) ?? l.serviceType.hoursPerDay / 8)
        : l.serviceType.hoursPerDay / 8;
      const wk = SCHEDULE_WEEKDAYS[l.serviceType.schedule];
      const ll = lite(l);
      let n = 0;
      for (const d of days) if (wk.includes(d.weekday) && lineActiveOn(ll, end, d.date)) n++;
      if (n) contract.set(l.siteId, (contract.get(l.siteId) ?? 0) + n * l.quantity * unit);
    }
    const act = new Map(actual.map((x) => [x.siteId, Number(x._sum.workUnits?.toString() ?? 0)]));
    const rows: TableRow[] = [];
    for (const s of sites) {
      const c = Math.round((contract.get(s.id) ?? 0) * 100) / 100;
      const t = Math.round((act.get(s.id) ?? 0) * 100) / 100;
      if (!c && !t) continue;
      rows.push({
        key: s.id,
        site: s.name,
        customer: s.customer.name,
        contractUnits: c,
        actualUnits: t,
        diff: Math.round((t - c) * 100) / 100,
        ratio: pct(t, c),
      });
    }
    return rows.sort(
      (x, y) => Number(x.diff) - Number(y.diff) || String(x.site).localeCompare(String(y.site), 'vi'),
    );
  }

  // ---- Tỷ lệ phương thức chấm theo cán bộ ---------------------------------
  private async methodRate(a: AuthContext, q: Filter & { from: string; to: string }): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    if (!sites.length) return [];
    const events = await this.db.attendanceEvent.findMany({
      where: {
        siteId: { in: sites.map((s) => s.id) },
        kind: { in: ['in', 'out'] },
        serverAt: { gte: vnInstant(q.from, 0), lt: vnInstant(addDay(q.to, 1), 0) },
      },
      select: { id: true, actorUserId: true, method: true },
    });
    // Lượt bị hủy (sự kiện void) không tính.
    const voided = new Set(
      (
        await this.db.attendanceEvent.findMany({
          where: { kind: 'void', voidsEventId: { in: events.map((e) => e.id) } },
          select: { voidsEventId: true },
        })
      ).map((v) => v.voidsEventId),
    );
    const by = new Map<string, { face: number; qr: number; manual: number; remote: number }>();
    for (const e of events) {
      if (voided.has(e.id) || !['face', 'qr', 'manual', 'remote'].includes(e.method)) continue;
      const r = by.get(e.actorUserId) ?? { face: 0, qr: 0, manual: 0, remote: 0 };
      r[e.method as 'face' | 'qr' | 'manual' | 'remote']++;
      by.set(e.actorUserId, r);
    }
    const users = new Map(
      (
        await this.db.user.findMany({
          where: { id: { in: [...by.keys()] } },
          select: { id: true, fullName: true },
        })
      ).map((u) => [u.id, u.fullName]),
    );
    return [...by.entries()]
      .map(([id, r]) => {
        const total = r.face + r.qr + r.manual + r.remote;
        return {
          key: id,
          officer: users.get(id) ?? 'Không rõ',
          total,
          ...r,
          manualPct: pct(r.manual, total),
          remotePct: pct(r.remote, total),
        };
      })
      .sort((x, y) => y.total - x.total || x.officer.localeCompare(y.officer, 'vi'));
  }
}
