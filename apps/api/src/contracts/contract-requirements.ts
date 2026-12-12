import { REQUIREMENT_SKIP_REASON, SCHEDULE_WEEKDAYS, requirementSpan, workDateOf } from '@bvsv/shared';
import { fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';

type Db = ReturnType<typeof getPrisma>;

export interface SyncResult {
  created: number;
  updated: number;
  removed: number;
  skipped: { lineId: string; reason: string }[];
}

const dayBefore = (ymd: string) =>
  new Date(Date.parse(`${ymd}T00:00:00.000Z`) - 86_400_000).toISOString().slice(0, 10);

/** Bỏ định biên của dòng từ ngày `cutoff` trở đi: chưa bắt đầu thì xóa, đã bắt đầu thì kết thúc ngày trước đó. */
async function endFrom(db: Db, lineId: string, cutoff: string, res: SyncResult) {
  const rows = await db.postRequirement.findMany({ where: { contractLineId: lineId } });
  for (const r of rows) {
    const from = fromDate(r.fromDate) as string;
    const to = fromDate(r.toDate);
    if (to && to < cutoff) continue;
    if (from >= cutoff) {
      await db.postRequirement.delete({ where: { id: r.id } });
      res.removed++;
    } else {
      await db.postRequirement.update({ where: { id: r.id }, data: { toDate: toDate(dayBefore(cutoff)) } });
      res.updated++;
    }
  }
}

/**
 * Đồng bộ định biên (`PostRequirement`) từ các dòng hợp đồng. Dòng cần có vị trí gác và mẫu ca;
 * thứ trong tuần theo loại dịch vụ. Định biên nhập tay trùng thì không ghi đè, dòng bị báo "skipped".
 * Gọi lại bao nhiêu lần cũng cho cùng kết quả.
 */
export async function syncContractRequirements(
  db: Db,
  contractId: string,
  now = new Date(),
): Promise<SyncResult> {
  const res: SyncResult = { created: 0, updated: 0, removed: 0, skipped: [] };
  const today = workDateOf(now);
  const c = await db.contract.findUniqueOrThrow({
    where: { id: contractId },
    include: { lines: { include: { serviceType: true } } },
  });
  const end = fromDate(c.endDate) as string;
  for (const l of c.lines) {
    const live = c.status === 'active';
    const span = live
      ? requirementSpan(
          {
            fromDate: fromDate(l.fromDate) as string,
            toDate: fromDate(l.toDate),
            closedFrom: fromDate(l.closedFrom),
          },
          end,
        )
      : null;
    if (!span) {
      // Nháp: bỏ hết; thanh lý/hủy/dòng đã đóng: giữ lịch sử tới hôm qua.
      await endFrom(db, l.id, c.status === 'draft' ? '0000-01-01' : today, res);
      continue;
    }
    if (!l.postId) {
      res.skipped.push({ lineId: l.id, reason: REQUIREMENT_SKIP_REASON.no_post });
      continue;
    }
    if (!l.shiftTemplateId) {
      res.skipped.push({ lineId: l.id, reason: REQUIREMENT_SKIP_REASON.no_shift });
      continue;
    }
    const weekdays = SCHEDULE_WEEKDAYS[l.serviceType.schedule];
    const others = await db.postRequirement.findMany({
      where: {
        postId: l.postId,
        shiftTemplateId: l.shiftTemplateId,
        OR: [{ contractLineId: null }, { contractLineId: { not: l.id } }],
      },
    });
    const clash = others.some((o) => {
      const oFrom = fromDate(o.fromDate) as string;
      const oTo = fromDate(o.toDate) ?? '9999-12-31';
      return (
        oFrom <= span.to && span.from <= oTo && (o.weekdays as number[]).some((d) => weekdays.includes(d))
      );
    });
    if (clash) {
      res.skipped.push({ lineId: l.id, reason: REQUIREMENT_SKIP_REASON.conflict });
      continue;
    }
    const data = {
      postId: l.postId,
      shiftTemplateId: l.shiftTemplateId,
      weekdays,
      headcount: l.quantity,
      fromDate: toDate(span.from),
      toDate: toDate(span.to),
      contractLineId: l.id,
    };
    const mine = await db.postRequirement.findMany({
      where: { contractLineId: l.id },
      orderBy: { fromDate: 'asc' },
    });
    if (mine.length) {
      await db.postRequirement.update({ where: { id: mine[0]!.id }, data });
      res.updated++;
      for (const extra of mine.slice(1)) {
        await db.postRequirement.delete({ where: { id: extra.id } });
        res.removed++;
      }
    } else {
      await db.postRequirement.create({ data });
      res.created++;
    }
  }
  return res;
}
