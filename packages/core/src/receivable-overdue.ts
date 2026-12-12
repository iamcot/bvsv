import type { PrismaClient } from '@bvsv/db';
import { dueOverdueMilestone, overdueDays, receivableDueDate, workDateOf } from '@bvsv/shared';
import { notify } from './alerts.js';

const ymd = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Nhắc nợ quá hạn (C5): khoản phải thu còn nợ, quá hạn 1/30/60/90 ngày (hạn = hết kỳ + 30 ngày), mỗi mốc một lần
 * (`receivable_notices` khóa duy nhất, ghi trước khi gửi). Người nhận: người phụ trách hợp đồng và kế toán.
 * Sau thời gian ngừng chỉ báo mốc cao nhất đã tới. Trả số khoản đã nhắc.
 */
export async function scanOverdueReceivables(db: PrismaClient, now: Date): Promise<{ sent: number }> {
  const today = workDateOf(now);
  const rows = await db.receivable.findMany({
    where: {
      contract: { status: { in: ['active', 'expired'] } },
      periodTo: { lt: new Date(`${today}T00:00:00.000Z`) },
    },
    include: {
      contract: { select: { number: true, ownerUserId: true, customer: { select: { name: true } } } },
      receipts: { select: { amount: true } },
      notices: { select: { milestone: true } },
    },
  });
  const accountants = (
    await db.userRole.findMany({
      where: { role: { code: 'accountant' }, user: { status: 'active' } },
      select: { userId: true },
    })
  ).map((x) => x.userId);
  let sent = 0;
  for (const r of rows) {
    const received = r.receipts.reduce((s, x) => s + Number(x.amount), 0);
    if (received >= Number(r.amount)) continue;
    const due = receivableDueDate(ymd(r.periodTo));
    const days = overdueDays(due, today);
    const milestone = dueOverdueMilestone(
      days,
      r.notices.map((n) => n.milestone),
    );
    if (milestone == null) continue;
    try {
      await db.receivableNotice.create({ data: { receivableId: r.id, milestone } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
    const to = new Set(accountants);
    if (r.contract.ownerUserId) to.add(r.contract.ownerUserId);
    await notify(db, [...to], {
      kind: 'receivable_overdue',
      receivableId: r.id,
      code: r.contract.number,
      message: r.contract.customer.name,
      count: days,
      toDate: due,
    });
    sent++;
  }
  return { sent };
}
