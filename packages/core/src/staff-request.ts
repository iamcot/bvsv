import type { Prisma } from '@bvsv/db';

type Tx = Prisma.TransactionClient;
export class StaffRequestFull extends Error {
  constructor(
    readonly need: number,
    readonly have: number,
  ) {
    super(`Chỉ huy chỉ xin ${need} người cho ca này và đã điều đủ ${have} người`);
  }
}

const idsOf = (r: { resolution: unknown }) =>
  (r.resolution as { dispatchIds?: string[] } | null)?.dispatchIds ?? [];

/**
 * Gắn một lệnh điều động vào yêu cầu xin người bù đang mở của cùng mục tiêu/ngày/ca (nếu có). Đủ số người thì đóng
 * yêu cầu; đã đủ rồi thì ném `StaffRequestFull` (không điều dư). Không có yêu cầu thì không làm gì. Gọi trong transaction.
 */
export async function attachToStaffRequest(
  tx: Tx,
  d: { dispatchId: string; siteId: string; workDate: Date; shiftTemplateId: string; alertId?: string },
  actorUserId: string,
  now: Date,
): Promise<{ alertId: string; assigned: number; need: number } | null> {
  const req = await tx.alert.findFirst({
    where: d.alertId
      ? { id: d.alertId, kind: 'staff_request' }
      : {
          kind: 'staff_request',
          siteId: d.siteId,
          workDate: d.workDate,
          shiftTemplateId: d.shiftTemplateId,
          status: { in: ['open', 'acknowledged', 'resolved'] },
        },
    orderBy: { openedAt: 'desc' },
  });
  await attachToPostGap(tx, d, actorUserId, now);
  if (!req || req.status === 'dismissed') return null;
  const prev = idsOf(req);
  const need = req.expected ?? 1;
  if (prev.includes(d.dispatchId)) return { alertId: req.id, assigned: prev.length, need };
  if (prev.length >= need) throw new StaffRequestFull(need, prev.length);
  const ids = [...prev, d.dispatchId];
  const done = ids.length >= need;
  await tx.alert.update({
    where: { id: req.id },
    data: {
      status: done ? 'resolved' : 'acknowledged',
      ackBy: req.ackBy ?? actorUserId,
      ackAt: req.ackAt ?? now,
      resolvedBy: done ? actorUserId : null,
      resolvedAt: done ? now : null,
      actual: ids.length,
      resolution: { action: 'reassign', dispatchIds: ids, dispatchId: d.dispatchId },
    },
  });
  return { alertId: req.id, assigned: ids.length, need };
}

/**
 * Gắn lệnh vào cảnh báo thủng vị trí đang mở của cùng mục tiêu/ngày/ca còn thiếu người (chưa đủ lệnh bù), gán luôn
 * vị trí đó cho ca của người được điều nếu ca chưa có vị trí. Đủ lệnh bù thì cảnh báo chuyển "đã xử lý".
 */
async function attachToPostGap(
  tx: Tx,
  d: { dispatchId: string; siteId: string; workDate: Date; shiftTemplateId: string },
  actorUserId: string,
  now: Date,
): Promise<void> {
  const disp = await tx.dispatch.findUnique({
    where: { id: d.dispatchId },
    select: { rosterEntryId: true, rosterEntry: { select: { postId: true } } },
  });
  const entryPost = disp?.rosterEntry?.postId ?? null;
  const all = await tx.alert.findMany({
    where: {
      kind: 'post_gap',
      siteId: d.siteId,
      workDate: d.workDate,
      shiftTemplateId: d.shiftTemplateId,
      status: { in: ['open', 'acknowledged'] },
    },
    orderBy: { openedAt: 'asc' },
  });
  // Lệnh đã chỉ định vị trí: chỉ bù cho cảnh báo của vị trí đó.
  const gaps = entryPost ? all.filter((g) => g.postId === entryPost) : all;
  for (const g of gaps) {
    const prev = idsOf(g);
    if (prev.includes(d.dispatchId)) return;
    const need = Math.max(1, (g.expected ?? 1) - (g.actual ?? 0));
    if (prev.length >= need) continue;
    const ids = [...prev, d.dispatchId];
    const done = ids.length >= need;
    await tx.alert.update({
      where: { id: g.id },
      data: {
        status: done ? 'resolved' : 'acknowledged',
        ackBy: g.ackBy ?? actorUserId,
        ackAt: g.ackAt ?? now,
        resolvedBy: done ? actorUserId : null,
        resolvedAt: done ? now : null,
        resolution: { action: 'reassign', dispatchIds: ids, reason: 'Đã điều động người bù' },
      },
    });
    if (disp?.rosterEntryId && g.postId && !entryPost)
      await tx.rosterEntry.updateMany({
        where: { id: disp.rosterEntryId, postId: null },
        data: { postId: g.postId },
      });
    return;
  }
}

/** Lệnh bị hủy/trả về: bỏ khỏi yêu cầu/cảnh báo thủng vị trí; cảnh báo đã đóng vì đủ người thì mở lại (đang xử lý). */
export async function detachFromStaffRequest(tx: Tx, dispatchId: string): Promise<void> {
  const reqs = await tx.alert.findMany({
    where: {
      kind: { in: ['staff_request', 'post_gap'] },
      status: { in: ['acknowledged', 'resolved'] },
    },
  });
  for (const r of reqs) {
    const prev = idsOf(r);
    if (!prev.includes(dispatchId)) continue;
    const ids = prev.filter((x) => x !== dispatchId);
    await tx.alert.update({
      where: { id: r.id },
      data: {
        status: 'acknowledged',
        resolvedBy: null,
        resolvedAt: null,
        ...(r.kind === 'staff_request' ? { actual: ids.length } : {}),
        resolution: { action: 'reassign', dispatchIds: ids },
      },
    });
  }
}
