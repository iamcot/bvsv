import { REQUIREMENT_SKIP_REASON } from '@bvsv/shared';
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
  const c = await db.contract.findUniqueOrThrow({
    where: { id: contractId },
    include: { lines: { include: { serviceType: { select: { name: true } } } } },
  });
  if (c.status !== 'active') return res;
  // Vị trí gắn nhầm sang mục tiêu khác (dữ liệu nhập cũ) coi như chưa gắn.
  const linked = await db.post.findMany({
    where: { id: { in: c.lines.map((l) => l.postId).filter((x): x is string => !!x) } },
    select: { id: true, siteId: true },
  });
  const siteOfPost = new Map(linked.map((p) => [p.id, p.siteId]));
  for (const l of c.lines) {
    if (l.closedFrom) continue;
    if (l.postId && siteOfPost.get(l.postId) === l.siteId) continue;
    const name = (l.positionName.trim() || l.serviceType.name).slice(0, 100);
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
  return res;
}
