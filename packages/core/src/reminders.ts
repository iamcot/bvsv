import type { PrismaClient } from '@bvsv/db';
import {
  DEFAULT_REMINDER_CONFIG,
  REMINDER_CONFIG_KEY,
  ageAt,
  parseFieldDate,
  daysUntil,
  reminderConfigSchema,
  reminderDue,
  workDateOf,
  type ReminderConfig,
} from '@bvsv/shared';
import { notify } from './alerts.js';

const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const ymd = (d: Date): string => d.toISOString().slice(0, 10);

export async function loadReminderConfig(db: PrismaClient): Promise<ReminderConfig> {
  const row = await db.setting.findUnique({ where: { key: REMINDER_CONFIG_KEY } });
  const parsed = reminderConfigSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_REMINDER_CONFIG;
}

/** Người nhận một việc: admin (nếu bật) + người cấu hình chung (nếu việc dùng mặc định) + người chọn riêng; chỉ tài khoản đang hoạt động. */
export async function reminderRecipients(
  db: PrismaClient,
  r: { notifyDefaults: boolean; recipientIds: unknown },
  cfg: ReminderConfig,
): Promise<string[]> {
  const ids = new Set<string>(Array.isArray(r.recipientIds) ? (r.recipientIds as string[]) : []);
  if (r.notifyDefaults) {
    for (const u of cfg.userIds) ids.add(u);
    if (cfg.includeAdmins) {
      const admins = await db.userRole.findMany({
        where: { role: { code: 'admin' }, user: { status: 'active' } },
        select: { userId: true },
      });
      for (const a of admins) ids.add(a.userId);
    }
  }
  if (!ids.size) return [];
  const active = await db.user.findMany({
    where: { id: { in: [...ids] }, status: 'active' },
    select: { id: true },
  });
  return active.map((u) => u.id);
}

/** Tên đối tượng + dòng chi tiết (nhãn giá trị, tuổi/số năm). null = đối tượng đã bị xóa (việc mồ côi). */
async function subjectInfo(
  db: PrismaClient,
  r: { subjectType: string | null; subjectId: string | null; kind: string; sourceId: string | null },
  occurrence: string,
): Promise<{ name?: string; extra?: string } | null> {
  if (r.subjectType !== 'customer' || !r.subjectId) return {};
  const c = await db.customer.findUnique({
    where: { id: r.subjectId },
    select: { name: true, shortName: true },
  });
  if (!c) return null;
  let extra: string | undefined;
  if (r.kind === 'field' && r.sourceId) {
    const v = await db.customerFieldValue.findUnique({
      where: { id: r.sourceId },
      include: { type: { select: { showAge: true, code: true } } },
    });
    if (!v) return null; // giá trị hồ sơ đã bị xóa
    const year = parseFieldDate(v.value)?.year ?? null;
    const age = v.type.showAge ? ageAt(year, occurrence) : null;
    extra =
      [v.label?.trim(), age ? `${age} ${v.type.code === 'birthday' ? 'tuổi' : 'năm'}` : '']
        .filter(Boolean)
        .join(' · ') || undefined;
  }
  return { name: c.shortName || c.name, extra };
}

/**
 * Quét nhắc việc: việc đang bật đã đến giờ nhắc (ngày xảy ra + giờ - nhắc trước) và chưa gửi cho lần xảy ra đó thì gửi
 * chuông + push tới người nhận. `reminder_runs` khóa duy nhất (reminder, ngày xảy ra) ghi trước khi gửi nên chạy lại/song song không báo trùng.
 * Trả số việc đã gửi.
 */
export async function scanReminders(db: PrismaClient, now: Date): Promise<{ sent: number }> {
  const today = workDateOf(now);
  const cfg = await loadReminderConfig(db);
  const reminders = await db.reminder.findMany({ where: { isActive: true } });
  let sent = 0;
  for (const r of reminders) {
    const occ = reminderDue(
      {
        eventDate: ymd(r.eventDate),
        eventTime: r.eventTime,
        repeat: r.repeat,
        leadDays: r.leadDays,
        leadHours: r.leadHours,
      },
      now,
    );
    if (!occ) continue;
    const info = await subjectInfo(db, r, occ);
    if (!info) {
      await db.reminder.update({ where: { id: r.id }, data: { isActive: false } });
      continue;
    }
    try {
      await db.reminderRun.create({ data: { reminderId: r.id, occurrence: dayDate(occ) } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') continue;
      throw e;
    }
    const to = await reminderRecipients(db, r, cfg);
    await notify(db, to, {
      kind: 'reminder',
      reminderId: r.id,
      reminderKind: r.kind,
      subjectType: r.subjectType ?? undefined,
      subjectId: r.subjectId ?? undefined,
      subjectName: info.name,
      message: r.title,
      note: [info.extra, r.note].filter(Boolean).join(' · ') || undefined,
      toDate: occ,
      count: daysUntil(occ, today),
    });
    await db.reminderRun.update({
      where: { reminderId_occurrence: { reminderId: r.id, occurrence: dayDate(occ) } },
      data: { recipients: to.length },
    });
    sent += to.length ? 1 : 0;
  }
  return { sent };
}
