import { REQUIREMENT_SKIP_REASON, SCHEDULE_WEEKDAYS, requirementSpan } from '@bvsv/shared';
import { fromDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';

type Db = ReturnType<typeof getPrisma>;

export interface SyncResult {
  created: number;
  updated: number;
  removed: number;
  skipped: { lineId: string; reason: string }[];
  /** Số vị trí gác tự tạo từ tên vị trí trong dòng hợp đồng. */
  postsCreated?: number;
}

/**
 * Đồng bộ VỊ TRÍ GÁC từ các dòng hợp đồng đang hiệu lực (quyết định 13/12/2026): hợp đồng chỉ nói
 * "mục tiêu nào, vị trí gì, số lượng bao nhiêu"; KHÔNG chọn ca và KHÔNG sinh định biên. Ca và số người
 * mỗi ca do người dùng nhập ở trang Định biên, lịch trực chỉ dựa vào Định biên.
 * Dòng chưa gắn vị trí thì tự tìm theo tên trong mục tiêu, chưa có thì tạo. Gọi lại nhiều lần vẫn cùng kết quả.
 * `updated` = số dòng hợp đồng vừa được gắn vào vị trí.
 */
export async function syncContractRequirements(db: Db, contractId: string): Promise<SyncResult> {
  const res: SyncResult = { created: 0, updated: 0, removed: 0, skipped: [] };
  const c = await db.contract.findUniqueOrThrow({ where: { id: contractId }, include: { lines: true } });
  if (c.status !== 'active') return res;
  for (const l of c.lines) {
    if (l.postId) continue;
    const name = l.positionName.trim().slice(0, 100);
    if (!name) {
      res.skipped.push({ lineId: l.id, reason: REQUIREMENT_SKIP_REASON.no_post });
      continue;
    }
    let post = await db.post.findFirst({ where: { siteId: l.siteId, name } });
    if (!post) {
      post = await db.post.create({ data: { siteId: l.siteId, name } });
      res.postsCreated = (res.postsCreated ?? 0) + 1;
    }
    await db.contractLine.update({ where: { id: l.id }, data: { postId: post.id } });
    res.updated++;
  }
  await seedStaffing(db, c.id, res);
  return res;
}

const minutes = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * Định biên khởi tạo (13/12/2026): vị trí của dòng hợp đồng đang hiệu lực mà CHƯA có dòng định biên nào thì
 * tự có một dòng khi chỉ có đúng một ca đang dùng có độ dài khớp loại vị trí (24/24 → ca 24 giờ). Số người = số
 * lượng hợp đồng (người dùng sửa lại được), thứ theo lịch của loại vị trí, thời gian theo dòng hợp đồng.
 * Nhiều ca cùng khớp (12/24: ca ngày/ca đêm) thì không đoán, để người dùng chọn ở trang Định biên.
 */
async function seedStaffing(db: Db, contractId: string, res: SyncResult): Promise<void> {
  const c = await db.contract.findUniqueOrThrow({
    where: { id: contractId },
    include: {
      lines: { where: { closedFrom: null, postId: { not: null } }, include: { serviceType: true } },
    },
  });
  const shifts = await db.shiftTemplate.findMany({ where: { isActive: true } });
  const dur = (s: { startTime: string; endTime: string }) =>
    ((((minutes(s.endTime) - minutes(s.startTime)) % 1440) + 1440) % 1440) / 60 || 24;
  const end = fromDate(c.endDate) as string;
  for (const l of c.lines) {
    const span = requirementSpan(
      { fromDate: fromDate(l.fromDate) as string, toDate: fromDate(l.toDate), closedFrom: null },
      end,
    );
    if (!span) continue;
    if (await db.postRequirement.count({ where: { postId: l.postId! } })) continue;
    const match = shifts.filter((s) => Math.abs(dur(s) - l.serviceType.hoursPerDay) < 0.5);
    if (match.length !== 1) continue;
    await db.postRequirement.create({
      data: {
        postId: l.postId!,
        shiftTemplateId: match[0]!.id,
        weekdays: SCHEDULE_WEEKDAYS[l.serviceType.schedule],
        headcount: l.quantity,
        fromDate: new Date(`${span.from}T00:00:00.000Z`),
        toDate: new Date(`${span.to}T00:00:00.000Z`),
        contractLineId: l.id,
      },
    });
    res.created++;
  }
}
