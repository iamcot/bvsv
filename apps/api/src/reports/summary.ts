/**
 * Báo cáo tổng quan (thuần, không đọc DB): tỷ lệ đủ người theo ngày, ca thủng, điều động, công theo chi nhánh.
 *
 * Đơn vị tính đủ người là "suất" = (mục tiêu, ca, ngày). Định biên của suất = tổng `headcount` các dòng định biên có
 * hiệu lực vào thứ đó. Có mặt = công ngày có trạng thái có đi làm (ok, muộn, thiếu chấm vào/ra). Đủ người của suất =
 * min(có mặt, định biên), để người dư ở suất này không bù cho suất khác. Chỉ tính các ngày tới hôm nay.
 */

export const PRESENT_STATUSES = new Set(['ok', 'late', 'missing_in', 'missing_out']);

export interface SiteInfo {
  id: string;
  code: string;
  name: string;
  branchId: string;
}
export interface BranchInfo {
  id: string;
  code: string;
  name: string;
}
export interface RequirementRow {
  siteId: string;
  shiftTemplateId: string;
  weekdays: number[];
  headcount: number;
  fromDate: string;
  toDate: string | null;
}
/** Công ngày đã gộp theo (mục tiêu, ca, ngày, trạng thái). */
export interface DayGroup {
  siteId: string;
  shiftTemplateId: string;
  workDate: string;
  status: string;
  count: number;
  workUnits: number;
}
/** Ca đã xếp nhưng chưa có công ngày (chưa tới giờ khóa). */
export interface PendingGroup {
  siteId: string;
  shiftTemplateId: string;
  workDate: string;
  count: number;
}
export interface GapRow {
  siteId: string;
  workDate: string;
  gapMinutes: number;
}
export interface DatedSiteRow {
  siteId: string;
  date: string;
}

export interface SummaryInput {
  from: string;
  to: string;
  today: string;
  sites: SiteInfo[];
  branches: BranchInfo[];
  requirements: RequirementRow[];
  days: DayGroup[];
  pending: PendingGroup[];
  gaps: GapRow[];
  dispatches: DatedSiteRow[];
  staffRequests: DatedSiteRow[];
}

export interface Metrics {
  required: number;
  present: number;
  filled: number;
  /** filled / required, null khi không có định biên. */
  rate: number | null;
  /** Như `rate` nhưng chỉ tính suất đã chốt hết công (không còn ca chờ), dùng cho KPI. */
  closedRequired: number;
  closedFilled: number;
  closedRate: number | null;
  slots: number;
  shortSlots: number;
  pending: number;
  gapAlerts: number;
  gapMinutes: number;
  dispatches: number;
  staffRequests: number;
  workUnits: number;
  late: number;
  absent: number;
  leave: number;
  missing: number;
}

const blank = (): Metrics => ({
  required: 0,
  present: 0,
  filled: 0,
  rate: null,
  closedRequired: 0,
  closedFilled: 0,
  closedRate: null,
  slots: 0,
  shortSlots: 0,
  pending: 0,
  gapAlerts: 0,
  gapMinutes: 0,
  dispatches: 0,
  staffRequests: 0,
  workUnits: 0,
  late: 0,
  absent: 0,
  leave: 0,
  missing: 0,
});

/** 1 = Thứ Hai … 7 = Chủ nhật. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86400_000)
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildSummary(input: SummaryInput) {
  const siteById = new Map(input.sites.map((s) => [s.id, s]));
  const dates = dateRange(input.from, input.to);
  const total = blank();
  const byDay = new Map(dates.map((d) => [d, blank()]));
  const bySite = new Map(input.sites.map((s) => [s.id, blank()]));
  const byBranch = new Map<string, Metrics>();
  for (const s of input.sites) if (!byBranch.has(s.branchId)) byBranch.set(s.branchId, blank());

  /** Cộng vào tổng, ngày, mục tiêu, chi nhánh cùng lúc. */
  const add = (siteId: string, date: string, f: (m: Metrics) => void) => {
    const site = siteById.get(siteId);
    const day = byDay.get(date);
    if (!site || !day) return;
    for (const m of [total, day, bySite.get(siteId), byBranch.get(site.branchId)]) if (m) f(m);
  };

  type Slot = { siteId: string; date: string; required: number; present: number; pending: number };
  const slots = new Map<string, Slot>();
  const slot = (siteId: string, shiftId: string, date: string) => {
    const k = `${siteId}|${shiftId}|${date}`;
    let s = slots.get(k);
    if (!s) slots.set(k, (s = { siteId, date, required: 0, present: 0, pending: 0 }));
    return s;
  };

  const past = dates.filter((d) => d <= input.today);
  for (const r of input.requirements) {
    if (!siteById.has(r.siteId)) continue;
    for (const d of past) {
      if (d < r.fromDate || (r.toDate && d > r.toDate)) continue;
      if (!r.weekdays.includes(isoWeekday(d))) continue;
      slot(r.siteId, r.shiftTemplateId, d).required += r.headcount;
    }
  }
  for (const g of input.days) {
    add(g.siteId, g.workDate, (m) => {
      m.workUnits += g.workUnits;
      if (g.status === 'late') m.late += g.count;
      if (g.status === 'absent') m.absent += g.count;
      if (g.status === 'leave') m.leave += g.count;
      if (g.status === 'missing_in' || g.status === 'missing_out') m.missing += g.count;
    });
    if (PRESENT_STATUSES.has(g.status) && g.workDate <= input.today)
      slot(g.siteId, g.shiftTemplateId, g.workDate).present += g.count;
  }
  for (const p of input.pending) {
    if (p.workDate > input.today) continue;
    add(p.siteId, p.workDate, (m) => (m.pending += p.count));
    slot(p.siteId, p.shiftTemplateId, p.workDate).pending += p.count;
  }
  for (const s of slots.values()) {
    if (!s.required) continue;
    const filled = Math.min(s.present, s.required);
    add(s.siteId, s.date, (m) => {
      m.slots += 1;
      m.required += s.required;
      m.present += s.present;
      m.filled += filled;
      if (s.pending === 0) {
        m.closedRequired += s.required;
        m.closedFilled += filled;
      }
      // Suất còn ca chưa chốt công thì chưa kết luận là thiếu.
      if (filled < s.required && s.pending === 0) m.shortSlots += 1;
    });
  }
  for (const g of input.gaps)
    add(g.siteId, g.workDate, (m) => {
      m.gapAlerts += 1;
      m.gapMinutes += g.gapMinutes;
    });
  for (const d of input.dispatches) add(d.siteId, d.date, (m) => (m.dispatches += 1));
  for (const r of input.staffRequests) add(r.siteId, r.date, (m) => (m.staffRequests += 1));

  const done = (m: Metrics): Metrics => ({
    ...m,
    workUnits: round2(m.workUnits),
    rate: m.required ? Math.round((m.filled / m.required) * 1000) / 1000 : null,
    closedRate: m.closedRequired ? Math.round((m.closedFilled / m.closedRequired) * 1000) / 1000 : null,
  });
  const branchInfo = new Map(input.branches.map((b) => [b.id, b]));

  return {
    from: input.from,
    to: input.to,
    today: input.today,
    totals: done(total),
    byDay: dates.map((date) => ({ date, ...done(byDay.get(date) as Metrics) })),
    byBranch: [...byBranch.entries()]
      .map(([id, m]) => {
        const b = branchInfo.get(id);
        return {
          id,
          code: b?.code ?? '',
          name: b?.name ?? 'Không rõ đơn vị',
          sites: input.sites.filter((s) => s.branchId === id).length,
          ...done(m),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    bySite: input.sites
      .map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        branchId: s.branchId,
        branchName: branchInfo.get(s.branchId)?.name ?? '',
        ...done(bySite.get(s.id) as Metrics),
      }))
      // Mục tiêu thiếu người nhiều nhất lên trước; mục tiêu không có định biên xuống cuối.
      .sort(
        (a, b) => (a.rate ?? 2) - (b.rate ?? 2) || b.gapAlerts - a.gapAlerts || a.name.localeCompare(b.name),
      ),
  };
}

export type Summary = ReturnType<typeof buildSummary>;
