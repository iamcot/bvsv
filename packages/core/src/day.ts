import type { Prisma } from '@bvsv/db';
import { computeDay, isArrivalSource, shiftOccurrence, type ShiftTemplateTimes } from '@bvsv/shared';
import { loadRules } from './rules.js';

/** Các loại báo nghỉ có lý do (không phải vắng): công ngày `leave`. */
export const LEAVE_ABSENCES: ReadonlySet<string> = new Set(['leave', 'sick', 'unpaid', 'training']);

export type Tx = Prisma.TransactionClient;

export const ymd = (d: Date): string => d.toISOString().slice(0, 10);

export const toTimes = (t: {
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  checkinFrom: string;
  checkinTo: string;
  checkoutFrom: string;
  checkoutTo: string;
  lockAfterMin: number;
  paidHours: { toString(): string } | number;
  workUnits: { toString(): string } | number;
}): ShiftTemplateTimes => ({
  startTime: t.startTime,
  endTime: t.endTime,
  crossesMidnight: t.crossesMidnight,
  checkinFrom: t.checkinFrom,
  checkinTo: t.checkinTo,
  checkoutFrom: t.checkoutFrom,
  checkoutTo: t.checkoutTo,
  lockAfterMin: t.lockAfterMin,
  paidHours: Number(t.paidHours),
  workUnits: Number(t.workUnits),
});

/**
 * Công ngày là dữ liệu suy ra: tính lại hoàn toàn từ sự kiện (bất biến) của một ca đã xếp.
 * Điều chỉnh (adjust_*) thắng lượt gốc; lượt bị `void` bỏ qua. Không đụng `locked_at`/`period_id`.
 */
export async function recomputeDay(tx: Tx, rosterEntryId: string, now: Date): Promise<void> {
  const entry = await tx.rosterEntry.findUnique({
    where: { id: rosterEntryId },
    include: { shiftTemplate: true },
  });
  if (!entry) return;
  const events = await tx.attendanceEvent.findMany({
    where: { rosterEntryId },
    orderBy: { serverAt: 'asc' },
  });
  const voided = new Set(
    events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId as string),
  );
  const live = events.filter((e) => e.kind !== 'void' && !voided.has(e.id));
  const pick = (plain: 'in' | 'out', adj: 'adjust_in' | 'adjust_out', last: boolean): Date | null => {
    const adjusted = live.filter((e) => e.kind === adj);
    if (adjusted.length) return (adjusted[adjusted.length - 1] as { serverAt: Date }).serverAt;
    const plains = live.filter((e) => e.kind === plain);
    if (!plains.length) return null;
    return (last ? plains[plains.length - 1] : plains[0])!.serverAt;
  };
  let inAt = pick('in', 'adjust_in', false);
  let outAt = pick('out', 'adjust_out', true);
  const times = toTimes(entry.shiftTemplate);
  const occ = shiftOccurrence(ymd(entry.workDate), times);
  // Người điều động luôn ghi nhận theo ca (đủ giờ ca), không theo giờ chấm thực tế; điều chỉnh đã duyệt vẫn thắng.
  // Chỉ áp khi ca đã kết thúc, không có báo nghỉ và người đó CÓ bấm chấm công (ít nhất một lượt vào hoặc ra);
  // không chấm thì không tính công. Ca đang diễn ra giữ lượt chấm thật để bảng trực ca hiển thị.
  if (entry.source === 'dispatch' && !entry.absence && now >= occ.endAt && (inAt || outAt)) {
    const adjIn = live.some((e) => e.kind === 'adjust_in');
    const adjOut = live.some((e) => e.kind === 'adjust_out');
    if (!adjIn) inAt = occ.startAt;
    if (!adjOut) outAt = occ.endAt;
  }
  const { toleranceMin, fullShiftIfPunched } = await loadRules(tx);
  const r = computeDay(occ, times, inAt, outAt, { toleranceMin, fullShiftIfPunched });
  // Báo nghỉ có phép trên trang trực ca: ca không có lượt chấm thì công ngày là `leave` thay vì `absent`.
  // Người đến do điều động/trực thay: không tính đi muộn.
  if (isArrivalSource(entry.source)) {
    r.lateMinutes = 0;
    if (r.status === 'late') r.status = 'ok';
  }
  const status =
    r.status === 'absent' && entry.absence && LEAVE_ABSENCES.has(entry.absence)
      ? ('leave' as const)
      : r.status;
  const data = {
    rosterEntryId,
    siteId: entry.siteId,
    inAt: r.inAt,
    outAt: r.outAt,
    workedMinutes: r.workedMinutes,
    nightMinutes: r.nightMinutes,
    lateMinutes: r.lateMinutes,
    earlyMinutes: r.earlyMinutes,
    workUnits: r.workUnits,
    status,
    computedAt: now,
  };
  await tx.attendanceDay.upsert({
    where: {
      employeeId_workDate_shiftTemplateId: {
        employeeId: entry.employeeId,
        workDate: entry.workDate,
        shiftTemplateId: entry.shiftTemplateId,
      },
    },
    create: {
      employeeId: entry.employeeId,
      workDate: entry.workDate,
      shiftTemplateId: entry.shiftTemplateId,
      ...data,
    },
    update: data,
  });
}
