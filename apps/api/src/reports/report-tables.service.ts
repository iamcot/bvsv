import { BadRequestException, Injectable } from '@nestjs/common';
import {
  FACE_REVIEW_FLAGS,
  SCHEDULE_WEEKDAYS,
  lineActiveOn,
  vnInstant,
  type ContractLineLite,
} from '@bvsv/shared';
import { fromDate, toDate } from '../common/http.js';
import { flagList } from '../timesheet/timesheet.service.js';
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

interface AttAgg {
  shifts: number;
  ok: number;
  late: number;
  missing: number;
  absent: number;
  leave: number;
  units: number;
  unlocked: number;
}
interface AccAgg {
  n: number;
  req: number;
  act: number;
  draft: number;
  approved: number;
  confirmed: number;
  sent: number;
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

/** Mục chưa có dữ liệu nguồn: hiện "Sắp có" trên giao diện, không chạy được. Hiện không còn mục nào. */
export const COMING_SOON: { type: string; title: string; reason: string }[] = [];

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
    quality: {
      title: 'Báo cáo chất lượng dịch vụ',
      group: 'Chất lượng',
      description:
        'Điểm kiểm tra, lỗi vi phạm còn mở, phản ánh của khách, sự cố an ninh và khen thưởng theo từng mục tiêu; mục tiêu điểm thấp, nhiều phản ánh nằm ở đầu.',
      note: 'Điểm = trung bình các phiếu kiểm tra trong kỳ (thang 100). Lỗi còn mở và phản ánh chưa đóng tính đến hiện tại, không phụ thuộc kỳ chọn. Phản ánh, sự cố, khen thưởng tính theo ngày phát sinh trong kỳ.',
      columns: [
        { key: 'site', label: 'Mục tiêu', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'inspections', label: 'Số lần kiểm tra', type: 'int', compare: true, sum: true },
        { key: 'avgScore', label: 'Điểm TB', type: 'dec', compare: true },
        { key: 'openViolations', label: 'Lỗi còn mở', type: 'int', sum: true },
        { key: 'complaints', label: 'Phản ánh khách', type: 'int', compare: true, sum: true },
        { key: 'openComplaints', label: 'Phản ánh chưa đóng', type: 'int', sum: true },
        { key: 'incidents', label: 'Sự cố', type: 'int', compare: true, sum: true },
        { key: 'seriousIncidents', label: 'Sự cố nghiêm trọng', type: 'int', sum: true },
        { key: 'commendations', label: 'Khen thưởng', type: 'int', compare: true, sum: true },
      ],
      run: (a, q) => this.quality(a, q),
    },
    attendance: {
      title: 'Báo cáo chấm công theo mục tiêu',
      group: 'Chấm công',
      description:
        'Số ca, đúng giờ, đi muộn, thiếu lượt chấm, vắng, nghỉ phép và số công của từng mục tiêu; mục tiêu đúng giờ thấp nằm ở đầu.',
      note: 'Tính từ công ngày trong kỳ (kể cả ngày chưa khóa). Đúng giờ (%) = ca đúng giờ / ca đã có lượt chấm vào.',
      columns: [
        { key: 'site', label: 'Mục tiêu', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'shifts', label: 'Số ca', type: 'int', compare: true, sum: true },
        { key: 'ok', label: 'Đúng giờ', type: 'int', sum: true },
        { key: 'late', label: 'Đi muộn', type: 'int', compare: true, sum: true },
        { key: 'missing', label: 'Thiếu lượt chấm', type: 'int', compare: true, sum: true },
        { key: 'absent', label: 'Vắng', type: 'int', compare: true, sum: true },
        { key: 'leave', label: 'Nghỉ phép', type: 'int', sum: true },
        { key: 'workUnits', label: 'Số công', type: 'dec', compare: true, sum: true },
        { key: 'onTimePct', label: 'Đúng giờ (%)', type: 'pct', compare: true },
        { key: 'unlocked', label: 'Chưa khóa', type: 'int', sum: true },
      ],
      run: (a, q) => this.attendanceBySite(a, q),
    },
    acceptance: {
      title: 'Báo cáo nghiệm thu theo mục tiêu',
      group: 'Hợp đồng',
      description:
        'Tình trạng biên bản nghiệm thu từng mục tiêu trong các tháng của kỳ: giờ phải cung cấp, giờ thực tế và số biên bản ở từng trạng thái.',
      note: 'Tính theo tháng chạm khoảng ngày đã chọn. Giờ thực tế/phải cung cấp lấy từ biên bản đã lập (kể cả nháp). Chưa lập = số biên bản nháp.',
      columns: [
        { key: 'site', label: 'Mục tiêu', type: 'text' },
        { key: 'customer', label: 'Khách hàng', type: 'text' },
        { key: 'reports', label: 'Số biên bản', type: 'int', compare: true, sum: true },
        { key: 'requiredHours', label: 'Giờ phải cung cấp', type: 'dec', compare: true, sum: true },
        { key: 'actualHours', label: 'Giờ thực tế', type: 'dec', compare: true, sum: true },
        { key: 'ratio', label: 'Thực tế / yêu cầu (%)', type: 'pct' },
        { key: 'draft', label: 'Nháp', type: 'int', sum: true },
        { key: 'approved', label: 'Đã duyệt', type: 'int', sum: true },
        { key: 'confirmed', label: 'Đã xác nhận', type: 'int', sum: true },
        { key: 'sent', label: 'Đã chuyển kế toán', type: 'int', sum: true },
      ],
      run: (a, q) => this.acceptanceBySite(a, q),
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
        { key: 'faceFlagged', label: 'Mặt có cờ', type: 'int', sum: true },
        { key: 'faceMismatch', label: 'Mặt không khớp', type: 'int', sum: true },
        { key: 'faceFlaggedPct', label: 'Mặt có cờ (%)', type: 'pct', compare: true },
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
      select: { id: true, actorUserId: true, method: true, flags: true },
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
    const by = new Map<
      string,
      { face: number; qr: number; manual: number; remote: number; faceFlagged: number; faceMismatch: number }
    >();
    for (const e of events) {
      if (voided.has(e.id) || !['face', 'qr', 'manual', 'remote'].includes(e.method)) continue;
      const r = by.get(e.actorUserId) ?? {
        face: 0,
        qr: 0,
        manual: 0,
        remote: 0,
        faceFlagged: 0,
        faceMismatch: 0,
      };
      r[e.method as 'face' | 'qr' | 'manual' | 'remote']++;
      if (e.method === 'face') {
        const fl = flagList(e.flags);
        if (FACE_REVIEW_FLAGS.some((f) => fl.includes(f))) r.faceFlagged++;
        if (fl.includes('face_mismatch')) r.faceMismatch++;
      }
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
          faceFlaggedPct: pct(r.faceFlagged, r.face),
        };
      })
      .sort((x, y) => y.total - x.total || x.officer.localeCompare(y.officer, 'vi'));
  }

  // ---- Chất lượng dịch vụ --------------------------------------------------
  private async quality(a: AuthContext, q: Filter & { from: string; to: string }): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    if (!sites.length) return [];
    const siteIn = { in: sites.map((s) => s.id) };
    const day = { gte: toDate(q.from), lte: toDate(q.to) };
    const at = { gte: vnInstant(q.from, 0), lt: vnInstant(addDay(q.to, 1), 0) };
    const [insp, openViol, complaints, openComplaints, incidents, awards] = await Promise.all([
      this.db.siteInspection.groupBy({
        by: ['siteId'],
        where: { siteId: siteIn, inspectDate: day },
        _count: { _all: true },
        _avg: { score: true },
      }),
      this.db.inspectionViolation.groupBy({
        by: ['siteId'],
        where: { siteId: siteIn, status: 'open' },
        _count: { _all: true },
      }),
      this.db.customerComplaint.groupBy({
        by: ['siteId'],
        where: { siteId: siteIn, receivedOn: day },
        _count: { _all: true },
      }),
      this.db.customerComplaint.groupBy({
        by: ['siteId'],
        where: { siteId: siteIn, status: { not: 'closed' } },
        _count: { _all: true },
      }),
      this.db.securityIncident.findMany({
        where: { siteId: siteIn, occurredAt: at },
        select: { siteId: true, severity: true },
      }),
      this.db.commendation.groupBy({
        by: ['siteId'],
        where: { siteId: siteIn, awardedOn: day },
        _count: { _all: true },
      }),
    ]);
    const cnt = (g: { siteId: string; _count: { _all: number } }[]) =>
      new Map(g.map((x) => [x.siteId, x._count._all]));
    const iMap = new Map(insp.map((x) => [x.siteId, x]));
    const [vM, cM, ocM, aM] = [cnt(openViol), cnt(complaints), cnt(openComplaints), cnt(awards)];
    const inc = new Map<string, { n: number; serious: number }>();
    for (const i of incidents) {
      const r = inc.get(i.siteId) ?? { n: 0, serious: 0 };
      r.n++;
      if (i.severity !== 'minor') r.serious++;
      inc.set(i.siteId, r);
    }
    const rows: TableRow[] = [];
    for (const s of sites) {
      const i = iMap.get(s.id);
      const row: TableRow = {
        key: s.id,
        site: s.name,
        customer: s.customer.name,
        inspections: i?._count._all ?? 0,
        avgScore: i?._avg.score == null ? null : round1(Number(i._avg.score.toString())),
        openViolations: vM.get(s.id) ?? 0,
        complaints: cM.get(s.id) ?? 0,
        openComplaints: ocM.get(s.id) ?? 0,
        incidents: inc.get(s.id)?.n ?? 0,
        seriousIncidents: inc.get(s.id)?.serious ?? 0,
        commendations: aM.get(s.id) ?? 0,
      };
      const busy = [
        'inspections',
        'openViolations',
        'complaints',
        'openComplaints',
        'incidents',
        'commendations',
      ];
      if (busy.some((k) => Number(row[k]) > 0)) rows.push(row);
    }
    return rows.sort(
      (x, y) =>
        Number(x.avgScore ?? 101) - Number(y.avgScore ?? 101) ||
        Number(y.complaints) - Number(x.complaints) ||
        String(x.site).localeCompare(String(y.site), 'vi'),
    );
  }

  // ---- Chấm công theo mục tiêu ---------------------------------------------
  private async attendanceBySite(
    a: AuthContext,
    q: Filter & { from: string; to: string },
  ): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    if (!sites.length) return [];
    const days = await this.db.attendanceDay.findMany({
      where: {
        siteId: { in: sites.map((s) => s.id) },
        workDate: { gte: toDate(q.from), lte: toDate(q.to) },
      },
      select: { siteId: true, status: true, workUnits: true, lockedAt: true },
    });
    const by = new Map<string, AttAgg>();
    for (const d of days) {
      const r: AttAgg = by.get(d.siteId) ?? {
        shifts: 0,
        ok: 0,
        late: 0,
        missing: 0,
        absent: 0,
        leave: 0,
        units: 0,
        unlocked: 0,
      };
      r.shifts++;
      if (d.status === 'ok') r.ok++;
      else if (d.status === 'late') r.late++;
      else if (d.status === 'missing_in' || d.status === 'missing_out') r.missing++;
      else if (d.status === 'absent') r.absent++;
      else if (d.status === 'leave') r.leave++;
      r.units += Number(d.workUnits.toString());
      if (!d.lockedAt) r.unlocked++;
      by.set(d.siteId, r);
    }
    const rows: TableRow[] = [];
    for (const s of sites) {
      const r = by.get(s.id);
      if (!r) continue;
      rows.push({
        key: s.id,
        site: s.name,
        customer: s.customer.name,
        shifts: r.shifts,
        ok: r.ok,
        late: r.late,
        missing: r.missing,
        absent: r.absent,
        leave: r.leave,
        workUnits: Math.round(r.units * 100) / 100,
        onTimePct: pct(r.ok, r.ok + r.late),
        unlocked: r.unlocked,
      });
    }
    return rows.sort(
      (x, y) =>
        Number(x.onTimePct ?? 101) - Number(y.onTimePct ?? 101) ||
        String(x.site).localeCompare(String(y.site), 'vi'),
    );
  }

  // ---- Nghiệm thu theo mục tiêu --------------------------------------------
  private async acceptanceBySite(
    a: AuthContext,
    q: Filter & { from: string; to: string },
  ): Promise<TableRow[]> {
    const sites = await this.extra.sitesOf(a, q);
    if (!sites.length) return [];
    const reports = await this.db.acceptanceReport.findMany({
      where: { siteId: { in: sites.map((s) => s.id) }, month: { in: monthsBetween(q.from, q.to) } },
      select: { siteId: true, status: true, requiredHours: true, actualHours: true },
    });
    const by = new Map<string, AccAgg>();
    for (const r of reports) {
      const x: AccAgg = by.get(r.siteId) ?? {
        n: 0,
        req: 0,
        act: 0,
        draft: 0,
        approved: 0,
        confirmed: 0,
        sent: 0,
      };
      x.n++;
      x.req += Number(r.requiredHours.toString());
      x.act += Number(r.actualHours.toString());
      x[r.status]++;
      by.set(r.siteId, x);
    }
    const rows: TableRow[] = [];
    for (const s of sites) {
      const x = by.get(s.id);
      if (!x) continue;
      rows.push({
        key: s.id,
        site: s.name,
        customer: s.customer.name,
        reports: x.n,
        requiredHours: Math.round(x.req * 100) / 100,
        actualHours: Math.round(x.act * 100) / 100,
        ratio: pct(x.act, x.req),
        draft: x.draft,
        approved: x.approved,
        confirmed: x.confirmed,
        sent: x.sent,
      });
    }
    return rows.sort(
      (x, y) => Number(y.draft) - Number(x.draft) || String(x.site).localeCompare(String(y.site), 'vi'),
    );
  }
}
