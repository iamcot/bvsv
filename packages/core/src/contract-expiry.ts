import type { PrismaClient } from '@bvsv/db';
import { EXPIRY_MILESTONES, daysBetween, dueExpiryMilestone, workDateOf } from '@bvsv/shared';
import { notify } from './alerts.js';

const ymd = (d: Date): string => d.toISOString().slice(0, 10);
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);

/** Người nhận: người phụ trách hợp đồng + hành chính chi nhánh (hr_branch) của chi nhánh phụ trách và các đơn vị cha. */
async function recipients(
  db: PrismaClient,
  orgUnitId: string,
  ownerUserId: string | null,
): Promise<string[]> {
  const units = await db.orgUnit.findMany({ select: { id: true, parentId: true } });
  const parent = new Map(units.map((u) => [u.id, u.parentId]));
  const chain: string[] = [];
  for (let u: string | null | undefined = orgUnitId; u && !chain.includes(u); u = parent.get(u))
    chain.push(u);
  const hr = await db.userRole.findMany({
    where: { orgUnitId: { in: chain }, role: { code: 'hr_branch' }, user: { status: 'active' } },
    select: { userId: true },
  });
  const ids = new Set(hr.map((r) => r.userId));
  if (ownerUserId) {
    const owner = await db.user.findFirst({
      where: { id: ownerUserId, status: 'active' },
      select: { id: true },
    });
    if (owner) ids.add(owner.id);
  }
  return [...ids];
}

/**
 * Cảnh báo hợp đồng sắp hết hạn (90/60/30 ngày). Mỗi mốc gửi một lần cho mỗi ngày hết hạn
 * (`contract_expiry_notices` khóa duy nhất, ghi trước khi gửi nên chạy lại không báo trùng);
 * gia hạn làm đổi ngày hết hạn nên các mốc được báo lại. Sau thời gian ngừng chỉ báo mốc hiện tại.
 * Trả số thông báo đã gửi.
 */
export async function scanContractExpiry(db: PrismaClient, now: Date): Promise<{ sent: number }> {
  const today = workDateOf(now);
  const horizon = ymd(new Date(dayDate(today).getTime() + EXPIRY_MILESTONES[0] * 86_400_000));
  const contracts = await db.contract.findMany({
    where: { status: 'active', endDate: { gte: dayDate(today), lte: dayDate(horizon) } },
    include: { customer: { select: { name: true } }, expiryNotices: true },
  });
  let sent = 0;
  for (const c of contracts) {
    const end = ymd(c.endDate);
    const done = c.expiryNotices.filter((n) => ymd(n.endDate) === end).map((n) => n.milestone);
    const milestone = dueExpiryMilestone(end, today, done);
    if (milestone == null) continue;
    try {
      await db.contractExpiryNotice.create({
        data: { contractId: c.id, endDate: c.endDate, milestone },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') continue; // chạy song song: bên kia đã báo
      throw e;
    }
    const to = await recipients(db, c.orgUnitId, c.ownerUserId);
    await notify(db, to, {
      kind: 'contract_expiring',
      contractId: c.id,
      code: c.number,
      message: c.customer.name,
      count: daysBetween(today, end),
      toDate: end,
    });
    sent += to.length ? 1 : 0;
  }
  return { sent };
}
