import type { Site } from '../types';
import { shiftStartMs } from './roster';
import { hhmmToMin, vnDate } from '../api/mappers';
import { checkMinLen, type Check } from './rules-base';

export type RequestType = 'forgot_in' | 'forgot_out' | 'other';

export const REQUEST_TYPE_LABEL: Record<string, string> = {
  forgot_in: 'Quên chấm vào',
  forgot_out: 'Quên chấm ra',
  wrong_person: 'Chấm nhầm người',
  dispatch: 'Điều động',
  other: 'Khác',
};

export const REQUEST_STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Bị từ chối',
  cancelled: 'Đã hủy',
};

/** Ngày công của ca đang xét: ca qua đêm thuộc ngày bắt đầu ca. */
export function workDateFor(site: Site, now: number): string {
  return vnDate(shiftStartMs(site, now));
}

/**
 * Đổi "HH:mm" (giờ VN) thành mốc ISO UTC của ngày công. Ca qua đêm: giờ sau nửa đêm
 * (≤ 13:00) thuộc ngày hôm sau của ngày công.
 */
export function proposedIso(workDate: string, hhmm: string, site: Site): string | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return null;
  const min = hhmmToMin(hhmm);
  const night = site.shiftEndMin < site.shiftStartMin;
  const nextDay = night && min < site.shiftStartMin && min <= 13 * 60;
  const base = Date.parse(`${workDate}T00:00:00+07:00`);
  return new Date(base + (nextDay ? 86_400_000 : 0) + min * 60_000).toISOString();
}

export function checkRequestForm(input: {
  type: RequestType;
  inAt: string;
  outAt: string;
  reason: string;
  site: Site;
  workDate: string;
}): Check & { proposed?: { inAt?: string; outAt?: string } } {
  const { type, site, workDate } = input;
  const needIn = type === 'forgot_in' || type === 'other';
  const needOut = type === 'forgot_out' || type === 'other';
  const proposed: { inAt?: string; outAt?: string } = {};
  if (input.inAt.trim() || type === 'forgot_in') {
    const v = proposedIso(workDate, input.inAt.trim(), site);
    if (!v) return { ok: false, error: 'Giờ vào phải có dạng HH:mm, vd. 07:05.' };
    proposed.inAt = v;
  }
  if (input.outAt.trim() || type === 'forgot_out') {
    const v = proposedIso(workDate, input.outAt.trim(), site);
    if (!v) return { ok: false, error: 'Giờ ra phải có dạng HH:mm, vd. 19:02.' };
    proposed.outAt = v;
  }
  if (type === 'other' && !proposed.inAt && !proposed.outAt)
    return { ok: false, error: 'Nhập giờ vào hoặc giờ ra đề xuất.' };
  if (needIn && needOut && proposed.inAt && proposed.outAt && proposed.inAt >= proposed.outAt)
    return { ok: false, error: 'Giờ vào phải trước giờ ra.' };
  const r = checkMinLen(input.reason, 5, 'Nhập lý do giải trình (ít nhất 5 ký tự).');
  if (!r.ok) return r;
  return { ok: true, proposed };
}
