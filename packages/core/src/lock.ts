import type { PrismaClient } from '@bvsv/db';
import { shiftOccurrence } from '@bvsv/shared';
import { recomputeDay, toTimes, ymd } from './day.js';

/**
 * Khóa công tự động (F-50): ca nào đã quá `end + lock_after_min` mà công ngày chưa khóa thì tính lại lần cuối
 * (ca không có lượt chấm nào thành `absent`) rồi đặt `locked_at`. Chạy lặp được: ca đã khóa bị bỏ qua.
 * Từ lúc khóa, API ghi lượt chấm từ chối; chỉ còn đơn giải trình đã duyệt sinh sự kiện điều chỉnh.
 */
export async function lockDueDays(
  db: PrismaClient,
  now: Date,
  opts: { lookbackDays?: number } = {},
): Promise<number> {
  const lookback = opts.lookbackDays ?? 7;
  const entries = await db.rosterEntry.findMany({
    where: {
      status: 'planned',
      workDate: {
        gte: new Date(now.getTime() - lookback * 86400_000),
        lte: new Date(now.getTime() + 86400_000),
      },
      days: { none: { lockedAt: { not: null } } },
    },
    include: { shiftTemplate: true },
  });
  let locked = 0;
  for (const e of entries) {
    const occ = shiftOccurrence(ymd(e.workDate), toTimes(e.shiftTemplate));
    if (now < occ.lockAt) continue;
    await db.$transaction(async (tx) => {
      // Khóa hàng nhân viên để không lẫn với một lượt chấm đang ghi dở.
      await tx.$queryRaw`SELECT id FROM employees WHERE id = ${e.employeeId} FOR UPDATE`;
      await recomputeDay(tx, e.id, now);
      await tx.attendanceDay.updateMany({
        where: {
          employeeId: e.employeeId,
          workDate: e.workDate,
          shiftTemplateId: e.shiftTemplateId,
          lockedAt: null,
        },
        data: { lockedAt: now },
      });
    });
    locked++;
  }
  return locked;
}
