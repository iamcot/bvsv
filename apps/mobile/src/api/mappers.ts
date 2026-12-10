/** Đổi dữ liệu API sang kiểu của app. Thuần hàm để test được. */
import type { CommandLevel, Guard, Post, Region, RosterEntry, Site } from '../types';

export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export type ApiSite = {
  id: string;
  code: string;
  name: string;
  address: string | null;
  isSingleGuard: boolean;
  isActive?: boolean;
  plannedGuards?: number | null;
  orgUnit?: { id: string; code: string; name: string };
};
export type ApiPost = { id: string; name: string; sort?: number };
export type ApiRosterRow = {
  id: string;
  workDate: string;
  siteId: string;
  post: { id: string; name: string } | null;
  shift: { id: string; code: string; name: string; startTime: string; endTime: string };
  employee: { id: string; fullName: string };
  status: string;
};
export type ApiPerson = {
  id: string;
  code: string;
  name: string;
  phone: string | null;
  title: string | null;
  status: string;
  unit: { code: string; name: string; region: string | null };
  site: { name: string; group: string | null } | null;
};

export const DEFAULT_SHIFT = { start: 7 * 60, end: 19 * 60 };

export function hhmmToMin(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Mã ngày YYYY-MM-DD theo giờ VN. */
export function vnDate(ms: number): string {
  const d = new Date(ms + 7 * 3600_000);
  return d.toISOString().slice(0, 10);
}

/** Chức danh tự do trong hồ sơ → cấp chỉ huy. Chuỗi lạ coi là Bảo vệ. */
export function levelFromTitle(title: string | null | undefined): CommandLevel {
  const t = (title ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
  if (/can bo|nghiep vu|giam sat/.test(t)) return 'Cán bộ nghiệp vụ';
  if (/chi huy|doi truong|cht\b/.test(t)) return /chi huy/.test(t) ? 'Chỉ huy mục tiêu' : 'Đội trưởng';
  if (/to truong|ca truong/.test(t)) return 'Tổ trưởng';
  return 'Bảo vệ';
}

export function regionFrom(name: string | null | undefined): Region {
  const t = (name ?? '').toLowerCase();
  if (t.includes('bắc')) return 'Miền Bắc';
  if (t.includes('trung')) return 'Miền Trung';
  return 'Miền Nam';
}

export function mapPerson(p: ApiPerson, officerSiteNames: Set<string>): Guard {
  return {
    id: p.id,
    code: p.code,
    name: p.name,
    phone: p.phone ?? '',
    level: levelFromTitle(p.title),
    region: regionFrom(p.unit.region),
    branch: p.unit.name,
    homeSiteId: null,
    manager: p.site && officerSiteNames.has(p.site.name) ? 'me' : '',
  };
}

/** Ca của mục tiêu lấy từ lịch xếp hôm nay; chưa có lịch thì dùng ca mặc định. */
export function mapSites(
  sites: ApiSite[],
  postsBySite: Map<string, ApiPost[]>,
  roster: ApiRosterRow[],
  region: Region = 'Miền Nam',
): Site[] {
  return sites.map((s) => {
    const shift = roster.find((r) => r.siteId === s.id)?.shift;
    const posts: Post[] = (postsBySite.get(s.id) ?? [])
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0))
      .map((p) => ({ id: p.id, name: p.name, required: 1 }));
    return {
      id: s.id,
      code: s.code,
      name: s.name,
      address: s.address ?? '',
      region,
      branch: s.orgUnit?.name ?? '',
      shiftStartMin: shift ? hhmmToMin(shift.startTime) : DEFAULT_SHIFT.start,
      shiftEndMin: shift ? hhmmToMin(shift.endTime) : DEFAULT_SHIFT.end,
      isolated: s.isSingleGuard,
      posts: posts.length
        ? posts
        : [{ id: `${s.id}:all`, name: 'Toàn mục tiêu', required: s.plannedGuards ?? 1 }],
    };
  });
}

export function mapRoster(rows: ApiRosterRow[], sites: Site[]): { roster: RosterEntry[]; people: Guard[] } {
  const roster: RosterEntry[] = [];
  const people = new Map<string, Guard>();
  for (const r of rows) {
    if (r.status === 'cancelled') continue;
    const site = sites.find((s) => s.id === r.siteId);
    if (!site) continue;
    roster.push({ guardId: r.employee.id, siteId: r.siteId, postId: r.post?.id ?? site.posts[0]!.id });
    if (!people.has(r.employee.id))
      people.set(r.employee.id, {
        id: r.employee.id,
        code: '',
        name: r.employee.fullName,
        phone: '',
        level: 'Bảo vệ',
        region: site.region,
        branch: site.branch,
        homeSiteId: site.id,
        manager: 'me',
      });
  }
  return { roster, people: [...people.values()] };
}

export type ApiDispatch = {
  id: string;
  employeeId: string;
  fromSiteId: string | null;
  toSiteId: string;
  reason: string | null;
  status: 'draft' | 'active' | 'cancelled';
  createdAt: string;
  employee?: { id: string; fullName: string };
  fromSite?: { id: string; code: string; name: string } | null;
  workDate?: string | null;
  canConfirm?: boolean;
};

import type { CorrectionRequest, Dispatch } from '../types';

/** Lệnh điều động từ API → kiểu của app. `draft` = chờ bên quản lý người đó xác nhận. */
export function mapDispatch(d: ApiDispatch, postId: string | null = null, knownName?: string): Dispatch {
  return {
    id: d.id,
    guardId: d.employeeId,
    guardName: d.employee?.fullName ?? knownName ?? 'Nhân viên',
    toSiteId: d.toSiteId,
    postId,
    fromLabel: d.fromSite?.name ?? 'Không rõ mục tiêu cũ',
    relation: d.status === 'draft' ? 'other-manager' : 'same-manager',
    reason: d.reason ?? '',
    createdAt: Date.parse(d.createdAt),
    status: d.status === 'active' ? 'confirmed' : d.status === 'cancelled' ? 'rejected' : 'draft',
    canConfirm: d.canConfirm,
  };
}

export type ApiRequest = {
  id: string;
  code: string;
  employeeId: string;
  workDate: string | null;
  type: string;
  proposed: { inAt?: string; outAt?: string } | null;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  awaitingRole: string | null;
  createdAt: string;
  employee?: { id: string; fullName: string };
};

export function mapRequest(r: ApiRequest, knownName?: string): CorrectionRequest {
  return {
    id: r.id,
    code: r.code,
    guardId: r.employeeId,
    guardName: r.employee?.fullName ?? knownName ?? 'Nhân viên',
    workDate: r.workDate ?? '',
    type: r.type,
    reason: r.reason,
    status: r.status,
    awaitingRole: r.awaitingRole,
    createdAt: Date.parse(r.createdAt),
    proposed: r.proposed ?? {},
  };
}

export type ApiAlert = {
  id: string;
  kind: string;
  siteId: string | null;
  postId: string | null;
  employeeId: string | null;
  workDate: string | null;
  expected: number | null;
  actual: number | null;
  missing: number | null;
  level: number;
  status: 'open' | 'acknowledged' | 'resolved' | 'dismissed';
  openedAt: string;
  resolution?: { reason?: string; auto?: boolean } | null;
  gapMinutes: number;
};

import type { Alert } from '../types';

/** Cảnh báo từ API → thẻ cảnh báo của app. Tên mục tiêu/vị trí lấy từ danh sách mục tiêu đã tải. */
export function mapAlert(a: ApiAlert, sites: Site[]): Alert | null {
  const kind =
    a.kind === 'post_gap' ||
    a.kind === 'missing_checkout' ||
    a.kind === 'out_of_geofence' ||
    a.kind === 'double_checkin'
      ? a.kind
      : null;
  if (!kind || !a.siteId) return null;
  const site = sites.find((s) => s.id === a.siteId);
  const post = site?.posts.find((p) => p.id === a.postId);
  const where = site?.name ?? 'Mục tiêu';
  let title: string;
  let detail = where;
  if (kind === 'post_gap') {
    title = `Thủng vị trí ${post?.name ?? ''}`.trim();
    const miss = a.missing ?? 1;
    detail = `${where}: thiếu ${miss}${a.expected !== null ? `/${a.expected}` : ''} người${a.gapMinutes ? `, đã ${a.gapMinutes} phút` : ''}.`;
  } else if (kind === 'missing_checkout') {
    title = 'Chưa chấm ra ca';
    detail = `${where}: ca đã khóa mà chưa có lượt ra, cần đơn giải trình.`;
  } else if (kind === 'out_of_geofence') {
    title = 'Chấm ngoài phạm vi mục tiêu';
  } else {
    title = 'Chấm vào trùng';
  }
  return {
    id: a.id,
    kind,
    siteId: a.siteId,
    postId: a.postId ?? undefined,
    severity: kind === 'post_gap' || a.level >= 2 ? 'bad' : 'warn',
    title,
    detail,
    at: Date.parse(a.openedAt),
    status: a.status === 'open' ? 'open' : a.status === 'acknowledged' ? 'acknowledged' : 'resolved',
    resolution:
      a.status === 'resolved' || a.status === 'dismissed'
        ? a.resolution?.auto
          ? 'Tự đóng: đủ người trở lại'
          : (a.resolution?.reason ?? '')
        : undefined,
    level: a.level,
    gapMinutes: a.gapMinutes,
  };
}
