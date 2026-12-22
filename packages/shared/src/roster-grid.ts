/**
 * Logic thuần của trang Lịch trực: ô xếp ca = vị trí gác × ca × ngày, số người cần lấy từ định biên
 * (post_requirements), không tự chọn ca. Không phụ thuộc React để dễ kiểm tra.
 */
export type Post = { id: string; name: string; sort?: number };
export type ShiftT = {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  isActive: boolean;
};
export type Req = {
  id: string;
  postId: string;
  shiftTemplateId: string;
  /** 1 = Thứ Hai … 7 = Chủ nhật. */
  weekdays: number[];
  headcount: number;
  fromDate: string;
  toDate: string | null;
  /** Dòng hợp đồng sinh ra định biên này; null = nhập tay (không có số người để xếp lịch). */
  contractLineId?: string | null;
};
export type Entry = {
  id: string;
  workDate: string;
  siteId: string;
  post: { id: string; name: string } | null;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string };
  employee: { id: string; fullName: string };
  status: string;
  absence?: string | null;
};

/** Mã vị trí cho các ca cũ chưa gán vị trí. */
export const NO_POST = '_none';

export const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dayMs = 86400_000;
export const addDaysIso = (ymd: string, n: number): string =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * dayMs).toISOString().slice(0, 10);
/** Thứ trong tuần: 1 = Thứ Hai … 7 = Chủ nhật. */
export const isoWeekday = (ymd: string): number => {
  const d = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
};
export const dowLabel = (ymd: string): string => DOW[new Date(`${ymd}T00:00:00Z`).getUTCDay()] ?? '';
export const mondayOf = (ymd: string): string => addDaysIso(ymd, -(isoWeekday(ymd) - 1));
export const todayVn = (): string => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
export const monthDays = (month: string): string[] => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
export const weekDays = (anchor: string): string[] =>
  Array.from({ length: 7 }, (_, i) => addDaysIso(mondayOf(anchor), i));

/** Số người cần ở một vị trí, một ca, một ngày. Các dòng định biên không chồng nhau nên lấy dòng đầu khớp. */
export function requiredOn(reqs: Req[], postId: string, shiftId: string, ymd: string): number {
  const wd = isoWeekday(ymd);
  let n = 0;
  for (const r of reqs) {
    if (r.postId !== postId || r.shiftTemplateId !== shiftId) continue;
    if (r.fromDate > ymd || (r.toDate && r.toDate < ymd)) continue;
    if (!r.weekdays.includes(wd)) continue;
    n += r.headcount;
  }
  return n;
}

export type Row = { key: string; post: Post; shift: ShiftT };
export const rowKey = (postId: string, shiftId: string) => `${postId}|${shiftId}`;
export const slotKey = (postId: string, shiftId: string, ymd: string) => `${postId}|${shiftId}|${ymd}`;

/** Các hàng của bảng: mỗi cặp (vị trí, ca) có trong định biên, cộng các cặp đã có người xếp nhưng không còn trong định biên. */
export function buildRows(posts: Post[], reqs: Req[], shifts: ShiftT[], entries: Entry[]): Row[] {
  const sh = new Map(shifts.map((s) => [s.id, s]));
  const pairs = new Map<string, Row>();
  const add = (post: Post, shiftId: string) => {
    const s = sh.get(shiftId);
    if (s && !pairs.has(rowKey(post.id, shiftId)))
      pairs.set(rowKey(post.id, shiftId), { key: rowKey(post.id, shiftId), post, shift: s });
  };
  const byPost = new Map(posts.map((p) => [p.id, p]));
  for (const r of reqs) {
    const p = byPost.get(r.postId);
    if (p && r.headcount > 0) add(p, r.shiftTemplateId);
  }
  const none: Post = { id: NO_POST, name: 'Chưa gán vị trí', sort: 1e9 };
  for (const e of entries) {
    if (e.status === 'cancelled') continue;
    const p = e.post ? (byPost.get(e.post.id) ?? { id: e.post.id, name: e.post.name, sort: 1e8 }) : none;
    add(p, e.shift.id);
  }
  const order = (p: Post) => p.sort ?? 0;
  return [...pairs.values()].sort(
    (a, b) =>
      order(a.post) - order(b.post) ||
      a.post.name.localeCompare(b.post.name) ||
      a.shift.startTime.localeCompare(b.shift.startTime),
  );
}

/** Nhóm các ca đã xếp (bỏ ca hủy) theo ô vị trí × ca × ngày. */
export function groupEntries(entries: Entry[]): Map<string, Entry[]> {
  const m = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.status === 'cancelled') continue;
    const k = slotKey(e.post?.id ?? NO_POST, e.shift.id, e.workDate);
    const a = m.get(k);
    if (a) a.push(e);
    else m.set(k, [e]);
  }
  return m;
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return h * 60 + m;
};
/** Khoảng phút tính từ 00:00 của ngày công (ca qua đêm kết thúc sau 24:00). */
export function span(ymdIndex: number, s: { startTime: string; endTime: string }): [number, number] {
  const a = minutes(s.startTime);
  let b = minutes(s.endTime);
  if (b <= a) b += 1440;
  return [ymdIndex * 1440 + a, ymdIndex * 1440 + b];
}

export type Violation = { employeeId: string; workDate: string; message: string };
export const MIN_REST_MIN = 8 * 60;

/**
 * Vi phạm trong các ca đang hiển thị: trùng giờ; nghỉ giữa hai ca dưới 8 giờ (hai ca nối liền nhau ở
 * CÙNG vị trí và CÙNG ngày công là "một người ôm nhiều ca", cho phép); trực quá 6 ngày liên tiếp.
 */
export function findViolations(entries: Entry[], from: string): Violation[] {
  const by = new Map<string, Entry[]>();
  for (const e of entries) {
    if (e.status === 'cancelled') continue;
    const a = by.get(e.employee.id);
    if (a) a.push(e);
    else by.set(e.employee.id, [e]);
  }
  const out: Violation[] = [];
  const t0 = Date.parse(`${from}T00:00:00Z`);
  const idx = (ymd: string) => Math.round((Date.parse(`${ymd}T00:00:00Z`) - t0) / dayMs);
  for (const [id, list] of by) {
    const iv = list.map((e) => ({ e, s: span(idx(e.workDate), e.shift) })).sort((x, y) => x.s[0] - y.s[0]);
    for (let i = 1; i < iv.length; i++) {
      const p = iv[i - 1]!;
      const c = iv[i]!;
      const gap = c.s[0] - p.s[1];
      const samePost = (p.e.post?.id ?? NO_POST) === (c.e.post?.id ?? NO_POST);
      if (gap < 0) out.push({ employeeId: id, workDate: c.e.workDate, message: 'Trùng giờ với ca khác' });
      else if (gap < MIN_REST_MIN && !(gap === 0 && samePost && p.e.workDate === c.e.workDate))
        out.push({ employeeId: id, workDate: c.e.workDate, message: 'Nghỉ giữa hai ca dưới 8 giờ' });
    }
    const days = [...new Set(list.map((e) => e.workDate))].sort();
    let run = 1;
    for (let i = 1; i < days.length; i++) {
      run = addDaysIso(days[i - 1]!, 1) === days[i] ? run + 1 : 1;
      if (run === 7)
        out.push({ employeeId: id, workDate: days[i]!, message: 'Trực liên tục 7 ngày không nghỉ' });
    }
  }
  return out;
}

/** Cảnh báo khi xếp thêm `shiftId` ngày `ymd` cho nhân viên đã có các ca `existing` (cùng khoảng hiển thị). */
export function warnAdd(
  existing: Entry[],
  from: string,
  add: { workDate: string; postId: string; shift: ShiftT },
): string[] {
  const probe: Entry = {
    id: '_new',
    workDate: add.workDate,
    siteId: '',
    post: add.postId === NO_POST ? null : { id: add.postId, name: '' },
    shift: add.shift,
    employee: { id: 'x', fullName: '' },
    status: 'planned',
  };
  const mine = existing.map((e) => ({ ...e, employee: { id: 'x', fullName: '' } }));
  const before = new Set(findViolations(mine, from).map((v) => `${v.workDate}|${v.message}`));
  return [
    ...new Set(
      findViolations([...mine, probe], from)
        .filter((v) => !before.has(`${v.workDate}|${v.message}`))
        .map((v) => `${v.message} (${v.workDate.slice(8)}/${v.workDate.slice(5, 7)})`),
    ),
  ];
}

export type CoverageReq = Req & { siteId: string };
export type CoverageCount = { siteId: string; workDate: string; shiftTemplateId: string; n: number };
/** siteId -> ngày -> mã ca -> [số người cần, số người đã xếp]. Chỉ ghi ô có cần hoặc có người. */
export type CoverageMap = Record<string, Record<string, Record<string, [number, number]>>>;

/** Gộp định biên và số ca đã xếp thành độ phủ theo mục tiêu × ngày × ca (mọi vị trí cộng dồn). */
export function coverageBySite(reqs: CoverageReq[], counts: CoverageCount[], days: string[]): CoverageMap {
  const out: CoverageMap = {};
  const cell = (site: string, day: string, shift: string): [number, number] => {
    const s = (out[site] ??= {});
    const d = (s[day] ??= {});
    return (d[shift] ??= [0, 0]);
  };
  for (const r of reqs) {
    for (const day of days) {
      if (r.fromDate > day || (r.toDate && r.toDate < day) || !r.weekdays.includes(isoWeekday(day))) continue;
      cell(r.siteId, day, r.shiftTemplateId)[0] += r.headcount;
    }
  }
  for (const c of counts) cell(c.siteId, c.workDate, c.shiftTemplateId)[1] += c.n;
  return out;
}

/**
 * Số người theo định biên của một mục tiêu (hoặc một vị trí): cộng số người của các ca trong cùng một
 * thứ, lấy thứ đông nhất (dòng ngày thường và dòng cuối tuần không cộng dồn). Xét hôm nay và các ngày
 * định biên mới bắt đầu, nên dòng cũ và dòng thay thế nó không bị cộng đôi.
 */
export function requiredGuards(
  rows: readonly { weekdays: unknown; headcount: number; fromDate: string; toDate: string | null }[],
  today: string,
): number {
  const dates = new Set([today, ...rows.map((r) => r.fromDate).filter((d) => d > today)]);
  let peak = 0;
  for (const date of dates) {
    const byDay = new Map<number, number>();
    for (const r of rows) {
      if (r.fromDate > date || (r.toDate && r.toDate < date)) continue;
      for (const d of r.weekdays as number[]) byDay.set(d, (byDay.get(d) ?? 0) + r.headcount);
    }
    peak = Math.max(peak, ...byDay.values());
  }
  return peak;
}
