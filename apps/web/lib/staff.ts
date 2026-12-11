import { matches } from './text';

/** Dữ liệu trang "Nhân viên của tôi" và form nghỉ phép / đổi ca (GET /api/staff/mine). Hàm thuần có test. */

export type StaffShift = {
  id: string;
  workDate: string;
  siteId: string;
  siteName: string;
  shift: { id: string; name: string; startTime: string; endTime: string };
  source: 'plan' | 'dispatch' | 'swap';
  status: 'planned' | 'cancelled';
  absence: 'leave' | 'absent' | 'swapped' | null;
  absenceNote: string | null;
};
export type StaffPending = {
  id: string;
  code: string;
  type: 'leave' | 'swap';
  workDate: string;
  toDate: string | null;
};
export type StaffMember = {
  id: string;
  fullName: string;
  title: string | null;
  phone: string | null;
  hasPhoto: boolean;
  self: boolean;
  assignments: { siteId: string; siteName: string }[];
  shifts: StaffShift[];
  pending: StaffPending[];
};
export type StaffData = {
  from: string;
  to: string;
  today: string;
  selfEmployeeId: string | null;
  truncated: boolean;
  sites: { id: string; name: string }[];
  items: StaffMember[];
};

export const dmy = (d: string) => d.split('-').reverse().join('/');
const WD = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
/** "2026-12-12" → "T7 12/12". */
export const dayLabel = (d: string) => `${WD[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${dmy(d).slice(0, 5)}`;

/** Trạng thái một ca để hiển thị: chữ + lớp màu. */
export function shiftState(s: StaffShift): { label: string; cls: string } {
  if (s.absence === 'swapped') return { label: 'Đã đổi', cls: 'text-violet-700' };
  if (s.absence === 'leave') return { label: 'Nghỉ phép (P)', cls: 'text-amber-700' };
  if (s.absence === 'absent') return { label: 'Nghỉ không phép', cls: 'text-red-700' };
  if (s.source === 'swap') return { label: 'Trực thay', cls: 'text-violet-700' };
  if (s.source === 'dispatch') return { label: 'Điều động', cls: 'text-sky-700' };
  return { label: 'Có ca', cls: 'text-green-700' };
}

/** Ca còn đổi được (đang trong lịch, chưa báo nghỉ/đổi, từ hôm nay). */
export const swappable = (s: StaffShift, today: string) =>
  s.status === 'planned' && !s.absence && s.workDate >= today;

/** Ca sẽ thành nghỉ phép trong khoảng ngày. */
export const shiftsInRange = (m: StaffMember | undefined, from: string, to: string) =>
  (m?.shifts ?? []).filter((s) => s.status === 'planned' && s.workDate >= from && s.workDate <= (to || from));

export const filterStaff = (items: StaffMember[], q: string, siteId: string) =>
  items.filter(
    (m) => matches(m.fullName, q) && (!siteId || m.self || m.assignments.some((a) => a.siteId === siteId)),
  );

/** Mục tiêu để tải ảnh: nơi biên chế, nếu không có thì nơi có ca gần nhất. */
export const photoSite = (m: StaffMember) => m.assignments[0]?.siteId ?? m.shifts[0]?.siteId ?? null;
