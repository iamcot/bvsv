import type { PrismaClient } from '@bvsv/db';
import { EXPIRY_MILESTONES, daysBetween, dueExpiryMilestone, workDateOf } from '@bvsv/shared';
import { notify } from './alerts.js';
import { managersOfUnit } from './events.js';

const ymd = (d: Date): string => d.toISOString().slice(0, 10);
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);

/**
 * Nhắc hợp đồng lao động sắp hết hạn (90/60/30 ngày) cho hành chính của chi nhánh nhân viên. Mỗi mốc một lần cho mỗi
 * ngày hết hạn (khóa duy nhất ghi trước khi gửi); gia hạn (đổi ngày hết hạn) thì nhắc lại. Hợp đồng đã quá hạn
 * chuyển `expired`. Trả số hợp đồng đã nhắc và đã chuyển hết hạn.
 */
export async function scanLaborContractExpiry(
  db: PrismaClient,
  now: Date,
): Promise<{ sent: number; expired: number }> {
  const today = workDateOf(now);
  const horizon = ymd(new Date(dayDate(today).getTime() + EXPIRY_MILESTONES[0] * 86_400_000));
  const expired = await db.laborContract.updateMany({
    where: { status: 'active', endDate: { lt: dayDate(today) } },
    data: { status: 'expired' },
  });
  const rows = await db.laborContract.findMany({
    where: {
      status: 'active',
      endDate: { gte: dayDate(today), lte: dayDate(horizon) },
      employee: { status: 'active' },
    },
    include: {
      employee: { select: { orgUnitId: true, person: { select: { fullName: true } } } },
      notices: true,
    },
  });
  let sent = 0;
  for (const c of rows) {
    if (!c.endDate) continue;
    const end = ymd(c.endDate);
    const done = c.notices.filter((n) => ymd(n.expiresOn) === end).map((n) => n.milestone);
    const milestone = dueExpiryMilestone(end, today, done);
    if (milestone == null) continue;
    try {
      await db.laborContractExpiryNotice.create({
        data: { laborContractId: c.id, expiresOn: c.endDate, milestone },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
    const to = await managersOfUnit(db, c.employee.orgUnitId, ['hr_branch', 'hr_head']);
    await notify(db, to, {
      kind: 'labor_contract_expiring',
      employeeId: c.employeeId,
      employeeName: c.employee.person.fullName,
      code: c.contractNo,
      count: daysBetween(today, end),
      toDate: end,
    });
    sent += to.length ? 1 : 0;
  }
  return { sent, expired: expired.count };
}
