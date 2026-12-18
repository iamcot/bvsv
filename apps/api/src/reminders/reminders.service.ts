import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  REMINDER_CONFIG_KEY,
  REMINDER_KIND_LABEL,
  REMINDER_SUBJECT_LABEL,
  fieldValueProblem,
  parseFieldDate,
  leadLabel,
  nextOccurrence,
  reminderConfigSchema,
  workDateOf,
  type CustomerFieldTypeInput,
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
    if (before.kind !== 'custom')
      throw new BadRequestException('Việc này sinh từ hồ sơ khách hàng: sửa trong hồ sơ');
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
    if (before.kind !== 'custom')
      throw new BadRequestException('Việc này sinh từ hồ sơ khách hàng: bỏ nhắc trong hồ sơ');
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

  // ---- loại trường hồ sơ -----------------------------------------------------------------------

  async fieldTypes() {
    return this.db.customerFieldType.findMany({ orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }] });
  }

  async createFieldType(a: AuthContext, input: CustomerFieldTypeInput, ip?: string) {
    this.checkType(input);
    if (await this.db.customerFieldType.findUnique({ where: { code: input.code } }))
      throw new BadRequestException('Mã loại trường đã có');
    const row = await this.db.customerFieldType.create({ data: this.typeData(input) });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_field_type.create',
      entity: 'customer_field_type',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }

  async updateFieldType(a: AuthContext, id: string, input: CustomerFieldTypeInput, ip?: string) {
    this.checkType(input);
    const before = await this.db.customerFieldType.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('Không tìm thấy loại trường');
    if (before.code !== input.code || before.dataType !== input.dataType) {
      const used = await this.db.customerFieldValue.count({ where: { typeId: id } });
      if (used)
        throw new BadRequestException('Loại trường đã có dữ liệu: không đổi mã hoặc kiểu dữ liệu, chỉ ẩn đi');
      if (
        before.code !== input.code &&
        (await this.db.customerFieldType.findUnique({ where: { code: input.code } }))
      )
        throw new BadRequestException('Mã loại trường đã có');
    }
    const row = await this.db.customerFieldType.update({ where: { id }, data: this.typeData(input) });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_field_type.update',
      entity: 'customer_field_type',
      entityId: id,
      before,
      after: input,
      ip,
    });
    return row;
  }

  async deleteFieldType(a: AuthContext, id: string, ip?: string) {
    const used = await this.db.customerFieldValue.count({ where: { typeId: id } });
    if (used) throw new BadRequestException(`Loại trường đang có ${used} giá trị: hãy ẩn đi thay vì xóa`);
    await this.db.customerFieldType.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('Không tìm thấy loại trường');
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_field_type.delete',
      entity: 'customer_field_type',
      entityId: id,
      ip,
    });
  }

  private checkType(i: CustomerFieldTypeInput) {
    if (i.remindable && i.dataType !== 'date')
      throw new BadRequestException('Chỉ trường kiểu ngày mới nhắc lịch được');
  }
  private typeData(i: CustomerFieldTypeInput) {
    return {
      code: i.code,
      label: i.label,
      dataType: i.dataType,
      remindable: i.remindable,
      defaultRepeat: i.defaultRepeat,
      defaultLeadDays: i.defaultLeadDays,
      defaultLeadHours: i.defaultLeadHours,
      showAge: i.showAge,
      sortOrder: i.sortOrder,
      isActive: i.isActive,
    };
  }

  // ---- hồ sơ khách hàng (giá trị động) -----------------------------------------------------------

  async customerProfile(customerId: string) {
    const c = await this.db.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        name: true,
        fields: { include: { type: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!c) throw new NotFoundException('Không tìm thấy khách hàng');
    const reminders = await this.db.reminder.findMany({
      where: { subjectType: 'customer', subjectId: customerId, kind: 'field' },
      select: { id: true, sourceId: true },
    });
    const rid = new Map(reminders.map((r) => [r.sourceId, r.id]));
    const fields = c.fields
      .map((f) => ({
        id: f.id,
        typeId: f.typeId,
        typeCode: f.type.code,
        typeLabel: f.type.label,
        dataType: f.type.dataType,
        remindable: f.type.remindable,
        sortOrder: f.type.sortOrder,
        label: f.label,
        value: f.value,
        remind: f.remind,
        remindRepeat: f.remindRepeat,
        remindLeadDays: f.remindLeadDays,
        remindLeadHours: f.remindLeadHours,
        reminderId: rid.get(f.id) ?? null,
      }))
      .sort((x, y) => x.sortOrder - y.sortOrder);
    return { customerId: c.id, customerName: c.name, fields };
  }

  /**
   * Lưu toàn bộ hồ sơ: giá trị có `id` thì sửa, không có thì thêm, giá trị không còn trong danh sách bị xóa.
   * Mỗi giá trị kiểu ngày có `remind` thì có một việc nhắc `kind = 'field'` (sourceId = id giá trị), tự tạo/sửa/xóa theo.
   */
  async saveCustomerProfile(a: AuthContext, customerId: string, input: CustomerProfileInput, ip?: string) {
    const c = await this.db.customer.findUnique({ where: { id: customerId }, select: { id: true } });
    if (!c) throw new NotFoundException('Không tìm thấy khách hàng');
    const types = new Map(
      (
        await this.db.customerFieldType.findMany({ where: { id: { in: input.fields.map((f) => f.typeId) } } })
      ).map((t) => [t.id, t]),
    );
    const existing = await this.db.customerFieldValue.findMany({ where: { customerId } });
    const existingIds = new Set(existing.map((e) => e.id));
    for (const f of input.fields) {
      const t = types.get(f.typeId);
      if (!t) throw new BadRequestException('Loại trường không tồn tại');
      const problem = fieldValueProblem(t.dataType, f.value);
      if (problem) throw new BadRequestException(`${t.label}: ${problem}`);
      if (f.remind && !t.remindable)
        throw new BadRequestException(`${t.label}: loại trường này không nhắc lịch`);
      if (f.id && !existingIds.has(f.id)) throw new BadRequestException('Giá trị không thuộc khách này');
    }
    const keep = new Set(input.fields.map((f) => f.id).filter(Boolean) as string[]);
    const removed = existing.filter((e) => !keep.has(e.id)).map((e) => e.id);
    await this.db.$transaction(async (tx) => {
      if (removed.length) {
        await tx.reminder.deleteMany({ where: { kind: 'field', sourceId: { in: removed } } });
        await tx.customerFieldValue.deleteMany({ where: { id: { in: removed } } });
      }
      for (const f of input.fields) {
        const t = types.get(f.typeId)!;
        const remind = f.remind && t.remindable;
        const data = {
          typeId: f.typeId,
          label: f.label?.trim() || null,
          value: f.value.trim(),
          remind,
          remindRepeat: f.remindRepeat,
          remindLeadDays: f.remindLeadDays,
          remindLeadHours: f.remindLeadHours,
          updatedBy: a.user.id,
        };
        const row = f.id
          ? await tx.customerFieldValue.update({ where: { id: f.id }, data })
          : await tx.customerFieldValue.create({ data: { customerId, ...data } });
        const old = await tx.reminder.findFirst({ where: { kind: 'field', sourceId: row.id } });
        const date = remind ? parseFieldDate(row.value) : null;
        if (date) {
          const fields = {
            title: (t.label + (row.label ? ` · ${row.label}` : '')).slice(0, 191),
            eventDate: toDate(date.ymd),
            repeat: row.remindRepeat,
            leadDays: row.remindLeadDays,
            leadHours: row.remindLeadHours,
          };
          if (old) await tx.reminder.update({ where: { id: old.id }, data: fields });
          else
            await tx.reminder.create({
              data: {
                subjectType: 'customer',
                subjectId: customerId,
                kind: 'field',
                sourceId: row.id,
                eventTime: '08:00',
                notifyDefaults: true,
                recipientIds: [],
                createdBy: a.user.id,
                ...fields,
              },
            });
        } else if (old) {
          await tx.reminder.delete({ where: { id: old.id } });
        }
      }
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'customer_profile.save',
      entity: 'customer',
      entityId: customerId,
      after: { fields: input.fields.length, removed: removed.length },
      ip,
    });
    return this.customerProfile(customerId);
  }
}
