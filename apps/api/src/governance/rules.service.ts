import { Injectable } from '@nestjs/common';
import { loadRules } from '@bvsv/core';
import { RULES_KEY, rulesSchema, type Rules } from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

/** Quy tắc toàn hệ thống (dung sai, hạn lập đơn, hạn mức chọn tay). Khung chấm vào/ra và giờ khóa nằm ở từng mẫu ca. */
@Injectable()
export class RulesService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  get(): Promise<Rules> {
    return loadRules(this.db);
  }

  async update(a: AuthContext, input: Rules, ip?: string): Promise<Rules> {
    const before = await this.get();
    const value = rulesSchema.parse(input);
    await this.db.setting.upsert({
      where: { key: RULES_KEY },
      create: { key: RULES_KEY, value, updatedBy: a.user.id },
      update: { value, updatedBy: a.user.id },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'rules.update',
      entity: 'setting',
      entityId: RULES_KEY,
      before,
      after: value,
      ip,
    });
    return value;
  }
}
