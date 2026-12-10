import type { Dispatch, DispatchRelation, Guard, Officer, Site } from '../types';
import { shiftEndMs, shiftStartMs } from './roster';

/** Quy tắc nghiệp vụ phía app (server vẫn kiểm tra lại, đây chỉ để phản hồi sớm). */
export const MANUAL_LIMIT_PER_MONTH = 5;
export const MIN_REASON_LEN = 5;
export const EARLY_WINDOW_MIN = 60;

import type { Check } from './rules-base';
export type { Check } from './rules-base';
const fail = (error: string, code?: string): Check => ({ ok: false, error, code });
const OK: Check = { ok: true };

/** Cửa sổ chấm vào: từ 60 phút trước ca đến hết ca. */
export function checkWindow(site: Site, now: number): Check {
  const start = shiftStartMs(site, now);
  const end = shiftEndMs(site, now);
  if (now < start - EARLY_WINDOW_MIN * 60000) return fail('Chưa tới giờ chấm (mở trước ca 60 phút).');
  if (now >= end) return fail('Ca đã kết thúc, ngày công đã khóa. Dùng đơn giải trình.', 'locked');
  return OK;
}

export function checkManual(reason: string, usedThisMonth: number): Check {
  if (usedThisMonth >= MANUAL_LIMIT_PER_MONTH)
    return fail(`Đã dùng hết ${MANUAL_LIMIT_PER_MONTH} lượt chọn tay trong tháng.`);
  if (reason.trim().length < MIN_REASON_LEN) return fail('Nhập lý do (ít nhất 5 ký tự).');
  return OK;
}

export function checkRemote(site: Site, note: string, hasPhoto: boolean): Check {
  if (!site.isolated) return fail('Chỉ mục tiêu chốt lẻ mới được chấm hộ từ xa.');
  if (note.trim().length < MIN_REASON_LEN) return fail('Ghi chú cuộc gọi xác nhận (ít nhất 5 ký tự).');
  if (!hasPhoto) return fail('Cần ảnh nhận ca do bảo vệ gửi.');
  return OK;
}

/** Phân loại người được điều động đột xuất so với phạm vi của cán bộ. */
export function classifyGuard(guard: Guard | null, officer: Officer): DispatchRelation {
  if (!guard) return 'outside-list';
  if (guard.manager === officer.name || guard.manager === 'me') return 'same-manager';
  if (officer.branch && guard.branch !== officer.branch) return 'other-branch';
  return 'other-manager';
}

export const RELATION_LABEL: Record<DispatchRelation, string> = {
  'same-manager': 'Cùng cán bộ quản lý',
  'other-manager': 'Cán bộ khác (cùng chi nhánh)',
  'other-branch': 'Chi nhánh khác',
  'outside-list': 'Ngoài danh sách',
};

export const RELATION_SHORT: Record<DispatchRelation, string> = {
  'same-manager': 'CỦA TÔI',
  'other-manager': 'CB KHÁC',
  'other-branch': 'CN KHÁC',
  'outside-list': 'NGOÀI DS',
};

export function checkDispatch(input: { guardName: string; reason: string; toSiteId: string | null }): Check {
  if (!input.toSiteId) return fail('Chọn mục tiêu nhận người.');
  if (!input.guardName.trim()) return fail('Nhập họ tên hoặc chọn người từ danh sách.');
  if (input.reason.trim().length < MIN_REASON_LEN) return fail('Nhập lý do điều động.');
  return OK;
}

/** Lệnh nháp chỉ chuyển thành chính thức khi cấp có thẩm quyền xác nhận. */
export function needsConfirmation(d: Pick<Dispatch, 'relation'>): boolean {
  return d.relation !== 'same-manager';
}
