import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  REMINDER_CONFIG_KEY,
  REMINDER_KIND_LABEL,
  REMINDER_SUBJECT_LABEL,
  birthdayEventDate,
  birthdayProblem,
  leadLabel,
  nextOccurrence,
  reminderConfigSchema,
  workDateOf,
  type CustomerProfileInput,
  type ReminderConfig,
  type ReminderInput,
} from '@bvsv/shared';
import { loadReminderConfig } from '@bvsv/core';
import type { Prisma } from '@bvsv/db';
import { AuditService } from '../audit/audit.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

/**
 * Nhắc việc chung và hồ sơ khách hàng. Việc nhắc sinh nhật (`kind = 'birthday'`) do hồ sơ khách hàng sinh ra và đồng bộ
 * mỗi lần lưu hồ sơ; các việc khác nhập tay. Việc gửi thông báo do worker (`scanReminders`) làm.
 */
@Injectable()
export class RemindersService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  private async subjectNames(rows: { subjectType: string | null; subjectId: string | null }[]) {
    const ids = [...new Set(rows.filter((r) => r.subjectType === 'customer').map((r) => r.subjectId!))];
    const cs = ids.length
      ? await this.db.customer.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, shortName: true },
        })
      : [];
    return new Map(cs.map((c) => [c.id, c.shortName || c.name]));
  }

  async list(q: { subjectType?: string; subjectId?: string; kind?: string; active?: boolean }) {
    const rows = await this.db.reminder.findMany({
      where: {
        ...(q.subjectType ? { subjectType: q.subjectType } : {}),
        ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        ...(q.kind ? { kind: q.kind } : {}),
        ...(q.active != null ? { isActive: q.active } : {}),
      },
      include: { runs: { orderBy: { occurrence: 'desc' }, take: 1 } },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    const names = await this.subjectNames(rows);
    const today = workDateOf(new Date());
    const out = rows.map((r) => {
      const next = nextOccurrence(ymd(r.eventDate), r.repeat, today);
      return {
        id: r.id,
        subjectType: r.subjectType,
        subjectId: r.subjectId,
        subjectLabel: r.subjectType ? (REMINDER_SUBJECT_LABEL[r.subjectType] ?? r.subjectType) : null,
        subjectName: r.subjectId ? (names.get(r.subjectId) ?? null) : null,
        kind: r.kind,
        kindLabel: REMINDER_KIND_LABEL[r.kind] ?? r.kind,
        title: r.title,
        note: r.note,
        eventDate: ymd(r.eventDate),
        eventTime: r.eventTime,
        repeat: r.repeat,
        leadDays: r.leadDays,
        leadHours: r.leadHours,
        leadText: leadLabel(r.leadDays, r.leadHours),
        notifyDefaults: r.notifyDefaults,
        recipientIds: (r.recipientIds as string[]) ?? [],
        isActive: r.isActive,
        nextOccurrence: next,
        lastSentFor: r.runs[0] ? ymd(r.runs[0].occurrence) : null,
      };
    });
    // Sắp theo lần xảy ra gần nhất; việc đã qua (không còn lần nào) xuống cuối.
    return out.sort((a, b) => (a.nextOccurrence ?? '9999').localeCompare(b.nextOccurrence ?? '9999'));
  }

  async create(a: AuthContext, input: ReminderInput, ip?: string) {
    await this.assertSubject(input.subjectType ?? null, input.subjectId ?? null);
    const row = await this.db.reminder.create({
      data: {
        subjectType: input.subjectType ?? null,
        subjectId: input.subjectId ?? null,
        kind: 'custom',
        title: input.title,
        note: input.note || null,
        eventDate: toDate(input.eventDate),
        eventTime: input.eventTime,
        repeat: input.repeat,
        leadDays: input.leadDays,
        leadHours: input.leadHours,
        notifyDefaults: input.notifyDefaults,
        recipientIds: input.recipientIds,
        isActive: input.isActive,
        createdBy: a.user.id,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'reminder.create',
      entity: 'reminder',
      entityId: row.id,
      after: input,
      ip,
    });
    return { id: row.id };
  }

  async update(a: AuthContext, id: string, input: ReminderInput, ip?: string) {
    const before = await this.db.reminder.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Không tìm thấy việc nhắc');
    if (before.kind === 'birthday')
      throw new BadRequestException('Nhắc sinh nhật sửa trong hồ sơ khách hàng');
    await this.assertSubject(input.subjectType ?? null, input.subjectId ?? null);
    await this.db.reminder.update({
      where: { id },
      data: {
        subjectType: input.subjectType ?? null,
        subjectId: input.subjectId ?? null,
        title: input.title,
        note: input.note || null,
        eventDate: toDate(input.eventDate),
        eventTime: input.eventTime,
        repeat: input.repeat,
        leadDays: input.leadDays,
        leadHours: input.leadHours,
        notifyDefaults: input.notifyDefaults,
        recipientIds: input.recipientIds,
        isActive: input.isActive,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'reminder.update',
      entity: 'reminder',
      entityId: id,
      before: { title: before.title, eventDate: ymd(before.eventDate), repeat: before.repeat },
      after: input,
      ip,
    });
    return { id };
  }

  async remove(a: AuthContext, id: string, ip?: string) {
    const before = await this.db.reminder.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Không tìm thấy việc nhắc');
    if (before.kind === 'birthday')
      throw new BadRequestException('Xóa ngày sinh trong hồ sơ khách hàng để bỏ nhắc sinh nhật');
    await this.db.reminder.delete({ where: { id } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'reminder.delete',
      entity: 'reminder',
      entityId: id,
      before: { title: before.title },
      ip,
    });
  }

  private async assertSubject(type: string | null, id: string | null) {
    if (type === 'customer' && id) {
      const c = await this.db.customer.findUnique({ where: { id }, select: { id: true } });
      if (!c) throw new BadRequestException('Không tìm thấy khách hàng');
    }
  }

  // ---- cấu hình người nhận chung -------------------------------------------------------------

  async config() {
    const [cfg, users] = await Promise.all([loadReminderConfig(this.db), this.recipientCandidates()]);
    return { ...cfg, users };
  }

  /** Tài khoản đang hoạt động có thể chọn làm người nhận. */
  async recipientCandidates() {
    const rows = await this.db.user.findMany({
      where: { status: 'active' },
      select: {
        id: true,
        username: true,
        fullName: true,
        roles: { select: { role: { select: { code: true } } } },
      },
      orderBy: { fullName: 'asc' },
      take: 1000,
    });
    return rows.map((u) => ({
      id: u.id,
      username: u.username,
      fullName: u.fullName,
      isAdmin: u.roles.some((r) => r.role.code === 'admin'),
    }));
  }

  async setConfig(a: AuthContext, input: ReminderConfig, ip?: string) {
    const value = reminderConfigSchema.parse(input);
    const known = await this.db.user.findMany({
      where: { id: { in: value.userIds }, status: 'active' },
      select: { id: true },
    });
    value.userIds = known.map((u) => u.id);
    const before = await loadReminderConfig(this.db);
    await this.db.setting.upsert({
      where: { key: REMINDER_CONFIG_KEY },
      create: { key: REMINDER_CONFIG_KEY, value: value as Prisma.InputJsonValue, updatedBy: a.user.id },
      update: { value: value as Prisma.InputJsonValue, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'reminder.config',
      entity: 'setting',
      entityId: REMINDER_CONFIG_KEY,
      before,
      after: value,
      ip,
    });
    return value;
  }

  // ---- hồ sơ khách hàng ----------------------------------------------------------------------

  async customerProfile(customerId: string) {
    const c = await this.db.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true, contact: true, profile: true },
    });
    if (!c) throw new NotFoundException('Không tìm thấy khách hàng');
    const reminder = await this.db.reminder.findFirst({
      where: { subjectType: 'customer', subjectId: customerId, kind: 'birthday' },
    });
    const p = c.profile;
    const contactName = (c.contact as { name?: string } | null)?.name ?? null;
    return {
      customerId: c.id,
      customerName: c.name,
      contactName,
      birthdayOf: p?.birthdayOf ?? null,
      birthDay: p?.birthDay ?? null,
      birthMonth: p?.birthMonth ?? null,
      birthYear: p?.birthYear ?? null,
      note: p?.note ?? null,
      leadDays: reminder?.leadDays ?? 1,
      leadHours: reminder?.leadHours ?? 0,
      reminderId: reminder?.id ?? null,
    };
  }

  /** Lưu hồ sơ; có ngày sinh thì tạo/cập nhật việc nhắc sinh nhật hằng năm, xóa ngày sinh thì bỏ việc đó. */
  async saveCustomerProfile(a: AuthContext, customerId: string, input: CustomerProfileInput, ip?: string) {
    const c = await this.db.customer.findUnique({
      where: { id: customerId },
      select: { id: true, name: true },
    });
    if (!c) throw new NotFoundException('Không tìm thấy khách hàng');
    const problem = birthdayProblem(input.birthDay, input.birthMonth, input.birthYear);
    if (problem) throw new BadRequestException(problem);
    const hasBirthday = input.birthDay != null && input.birthMonth != null;
    const data = {
      birthdayOf: input.birthdayOf || null,
      birthDay: hasBirthday ? input.birthDay! : null,
      birthMonth: hasBirthday ? input.birthMonth! : null,
      birthYear: hasBirthday ? (input.birthYear ?? null) : null,
      note: input.note || null,
      updatedBy: a.user.id,
    };
    await this.db.customerProfile.upsert({
      where: { customerId },
      create: { customerId, ...data },
      update: data,
    });
    const existing = await this.db.reminder.findFirst({
      where: { subjectType: 'customer', subjectId: customerId, kind: 'birthday' },
    });
    if (hasBirthday) {
      const fields = {
        title: `Sinh nhật ${c.name}`.slice(0, 191),
        eventDate: toDate(birthdayEventDate(input.birthDay!, input.birthMonth!, input.birthYear)),
        repeat: 'yearly' as const,
        leadDays: input.leadDays,
        leadHours: input.leadHours,
      };
      if (existing) await this.db.reminder.update({ where: { id: existing.id }, data: fields });
      else
        await this.db.reminder.create({
          data: {
            subjectType: 'customer',
            subjectId: customerId,
            kind: 'birthday',
            eventTime: '08:00',
            notifyDefaults: true,
            recipientIds: [],
            createdBy: a.user.id,
            ...fields,
          },
        });
    } else if (existing) {
      await this.db.reminder.delete({ where: { id: existing.id } });
    }
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_profile.save',
      entity: 'customer',
      entityId: customerId,
      after: { ...data, leadDays: input.leadDays, leadHours: input.leadHours },
      ip,
    });
    return this.customerProfile(customerId);
  }
}
