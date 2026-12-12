import type { Tx } from '@bvsv/core';
import { shiftOccurrence } from '@bvsv/shared';
import { toTimes } from '@bvsv/core';

/** Hạn phải có người thay: trước giờ vào ca bấy nhiêu phút (mặc định, chờ khách xác nhận Q23). */
export const REPLACEMENT_DEADLINE_MIN = 120;

export type ReplacementReason = 'leave' | 'sick' | 'absent' | 'no_show' | 'other';

export const REASON_LABEL: Record<ReplacementReason, string> = {
  leave: 'Nghỉ phép',
  sick: 'Nghỉ ốm',
  absent: 'Nghỉ không phép',
  no_show: 'Bỏ ca',
  other: 'Lý do khác',
};

/** Hạn có người = trước giờ bắt đầu ca `REPLACEMENT_DEADLINE_MIN` phút. Thuần để dễ kiểm thử. */
export function deadlineOf(startAt: Date): Date {
  return new Date(startAt.getTime() - REPLACEMENT_DEADLINE_MIN * 60_000);
}

/** Yêu cầu còn cần theo dõi (chưa xong, chưa hủy). */
export const ACTIVE_STATUSES = ['open', 'proposed', 'confirmed'] as const;

/** Quá hạn: còn `open`/`proposed` mà đã qua `deadlineAt` (đã `confirmed` thì không tính quá hạn). */
export const isOverdue = (status: string, deadlineAt: Date, now: Date): boolean =>
  (status === 'open' || status === 'proposed') && deadlineAt.getTime() < now.getTime();

/**
 * Tạo (hoặc mở lại) yêu cầu thay ca cho một ca vắng người. Gọi trong transaction của việc đặt vắng
 * (duyệt đơn nghỉ phép, tạo tay). Ca đã có yêu cầu đang theo dõi thì giữ nguyên; yêu cầu đã hủy/không thay được
 * thì mở lại; yêu cầu `covered` thì giữ (ca đã có người).
 */
export async function ensureReplacement(
  tx: Tx,
  e: {
    id: string;
    siteId: string;
    workDate: Date;
    shiftTemplateId: string;
    employeeId: string;
    shiftTemplate: Parameters<typeof toTimes>[0];
  },
  input: {
    reason: ReplacementReason;
    source: 'leave_request' | 'no_show' | 'manual';
    note?: string | null;
    createdBy: string | null;
  },
  now: Date,
): Promise<string> {
  const ymdStr = e.workDate.toISOString().slice(0, 10);
  const occ = shiftOccurrence(ymdStr, toTimes(e.shiftTemplate));
  const data = {
    siteId: e.siteId,
    workDate: e.workDate,
    shiftTemplateId: e.shiftTemplateId,
    absentEmployeeId: e.employeeId,
    reason: input.reason,
    source: input.source,
    deadlineAt: deadlineOf(occ.startAt),
    note: input.note?.slice(0, 255) ?? null,
    createdBy: input.createdBy,
  };
  const prior = await tx.shiftReplacement.findUnique({ where: { rosterEntryId: e.id } });
  if (!prior) {
    return (await tx.shiftReplacement.create({ data: { ...data, rosterEntryId: e.id, createdAt: now } })).id;
  }
  if (prior.status === 'cancelled' || prior.status === 'unfilled') {
    await tx.shiftReplacement.update({
      where: { id: prior.id },
      data: {
        ...data,
        status: 'open',
        replacementEmployeeId: null,
        dispatchId: null,
        confirmedBy: null,
        coveredAt: null,
      },
    });
  }
  return prior.id;
}
