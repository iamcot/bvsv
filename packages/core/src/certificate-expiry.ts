import type { PrismaClient } from '@bvsv/db';
import { EXPIRY_MILESTONES, daysBetween, dueExpiryMilestone, workDateOf } from '@bvsv/shared';
import { notify } from './alerts.js';

const ymd = (d: Date): string => d.toISOString().slice(0, 10);
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);

/** Người nhận: hành chính (hr_branch, hr_head) của chi nhánh nhân viên và các đơn vị cha, cộng tài khoản của chính nhân viên. */
async function recipients(db: PrismaClient, orgUnitId: string, employeeId: string): Promise<string[]> {
  const units = await db.orgUnit.findMany({ select: { id: true, parentId: true } });
  const parent = new Map(units.map((u) => [u.id, u.parentId]));
  const chain: string[] = [];
  for (let u: string | null | undefined = orgUnitId; u && !chain.includes(u); u = parent.get(u))
    chain.push(u);
  const hr = await db.userRole.findMany({
    where: {
      orgUnitId: { in: chain },
      role: { code: { in: ['hr_branch', 'hr_head'] } },
      user: { status: 'active' },
    },
    select: { userId: true },
  });
  const ids = new Set(hr.map((r) => r.userId));
  const self = await db.user.findFirst({
    where: { employeeId, status: 'active' },
    select: { id: true },
  });
  if (self) ids.add(self.id);
  return [...ids];
}

/**
 * Nhắc chứng chỉ sắp hết hạn (90/60/30 ngày) cho nhân viên còn làm việc. Mỗi mốc gửi một lần cho mỗi ngày hết hạn
 * (`certificate_expiry_notices` khóa duy nhất, ghi trước khi gửi nên chạy lại không báo trùng); cấp lại/gia hạn làm
 * đổi ngày hết hạn nên các mốc được nhắc lại. Sau thời gian ngừng chỉ báo mốc hiện tại. Trả số chứng chỉ đã nhắc.
 */
export async function scanCertificateExpiry(db: PrismaClient, now: Date): Promise<{ sent: number }> {
  const today = workDateOf(now);
  const horizon = ymd(new Date(dayDate(today).getTime() + EXPIRY_MILESTONES[0] * 86_400_000));
  const certs = await db.employeeCertificate.findMany({
    where: {
      expiresOn: { gte: dayDate(today), lte: dayDate(horizon) },
      employee: { status: 'active' },
    },
    include: {
      type: { select: { name: true } },
      employee: { select: { orgUnitId: true, person: { select: { fullName: true } } } },
      notices: true,
    },
  });
  let sent = 0;
  for (const c of certs) {
    if (!c.expiresOn) continue;
    const end = ymd(c.expiresOn);
    const done = c.notices.filter((n) => ymd(n.expiresOn) === end).map((n) => n.milestone);
    const milestone = dueExpiryMilestone(end, today, done);
    if (milestone == null) continue;
    try {
      await db.certificateExpiryNotice.create({
        data: { certificateId: c.id, expiresOn: c.expiresOn, milestone },
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') continue; // chạy song song: bên kia đã nhắc
      throw e;
    }
    const to = await recipients(db, c.employee.orgUnitId, c.employeeId);
    await notify(db, to, {
      kind: 'certificate_expiring',
      certificateId: c.id,
      employeeId: c.employeeId,
      employeeName: c.employee.person.fullName,
      code: c.type.name,
      count: daysBetween(today, end),
      toDate: end,
    });
    sent += to.length ? 1 : 0;
  }
  return { sent };
}
