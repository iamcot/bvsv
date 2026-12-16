import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { found, uniq } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { orgUnitWhere } from '../scope/scope-where.js';

type Kind = 'company' | 'region' | 'branch';
const PARENT_KIND: Record<Kind, Kind | null> = { company: null, region: 'company', branch: 'region' };

export interface CreateOrgUnit {
  parentId: string;
  kind: 'region' | 'branch';
  code: string;
  shortCode?: string | null;
  name: string;
}
export interface UpdateOrgUnit {
  name?: string;
  shortCode?: string | null;
  isActive?: boolean;
  parentId?: string;
}

@Injectable()
export class OrgService {
  constructor(
    private readonly audit: AuditService,
    private readonly contexts: AuthContextService,
  ) {}
  private get db() {
    return getPrisma();
  }

  /** Cây đơn vị: đơn vị trong phạm vi (inScope) cùng tổ tiên để dựng cây; đơn vị khác không lộ ra. */
  async tree(a: AuthContext) {
    const all = await this.db.orgUnit.findMany({ orderBy: [{ kind: 'asc' }, { code: 'asc' }] });
    const byId = new Map(all.map((u) => [u.id, u]));
    const siteUnits = await this.db.site.findMany({
      where: { id: { in: [...a.scope.siteIds] } },
      select: { orgUnitId: true },
      distinct: ['orgUnitId'],
    });
    const visible = new Set<string>();
    for (const start of [...a.scope.unitIds, ...siteUnits.map((s) => s.orgUnitId)]) {
      for (let id: string | null | undefined = start; id && !visible.has(id); id = byId.get(id)?.parentId)
        visible.add(id);
    }
    return all
      .filter((u) => visible.has(u.id))
      .map((u) => ({
        id: u.id,
        parentId: u.parentId && visible.has(u.parentId) ? u.parentId : null,
        kind: u.kind,
        code: u.code,
        shortCode: u.shortCode,
        name: u.name,
        isActive: u.isActive,
        inScope: a.scope.unitIds.has(u.id),
      }));
  }

  async create(a: AuthContext, input: CreateOrgUnit, ip?: string) {
    if (!a.scope.unitIds.has(input.parentId)) throw new ForbiddenException('Đơn vị cha ngoài phạm vi');
    const parent = found(await this.db.orgUnit.findFirst({ where: { id: input.parentId } }));
    if (PARENT_KIND[input.kind] !== parent.kind)
      throw new BadRequestException('Sai cấp: miền nằm dưới công ty, chi nhánh nằm dưới miền');
    const row = await uniq(
      this.db.orgUnit.create({
        data: { parentId: parent.id, kind: input.kind, code: input.code, shortCode: input.shortCode ?? null, name: input.name },
      }),
      'Mã đơn vị đã tồn tại',
    );
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'org_unit.create',
      entity: 'org_unit',
      entityId: row.id,
      after: input,
      ip,
    });
    return row;
  }

  async update(a: AuthContext, id: string, input: UpdateOrgUnit, ip?: string) {
    const before = found(
      await this.db.orgUnit.findFirst({ where: { AND: [{ id }, orgUnitWhere(a.scope)] } }),
    );
    if (before.kind === 'company' && (input.parentId !== undefined || input.isActive === false)) {
      throw new BadRequestException('Không đổi cha hoặc tắt đơn vị gốc');
    }
    if (input.parentId !== undefined && input.parentId !== before.parentId) {
      if (!a.scope.unitIds.has(input.parentId)) throw new ForbiddenException('Đơn vị cha mới ngoài phạm vi');
      const parent = found(await this.db.orgUnit.findFirst({ where: { id: input.parentId } }));
      if (PARENT_KIND[before.kind] !== parent.kind) throw new BadRequestException('Sai cấp đơn vị cha');
      // chống vòng lặp: cha mới không được là con cháu của chính nó
      const all = await this.db.orgUnit.findMany({ select: { id: true, parentId: true } });
      const parentOf = new Map(all.map((u) => [u.id, u.parentId]));
      for (let x: string | null | undefined = parent.id; x; x = parentOf.get(x)) {
        if (x === id) throw new BadRequestException('Không thể chuyển đơn vị vào chính nhánh con của nó');
      }
    }
    const row = await uniq(
      this.db.orgUnit.update({
        where: { id },
        data: { name: input.name, shortCode: input.shortCode, isActive: input.isActive, parentId: input.parentId },
      }),
      'Mã ngắn đã được đơn vị khác dùng',
    );
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'org_unit.update',
      entity: 'org_unit',
      entityId: id,
      before: { name: before.name, shortCode: before.shortCode, isActive: before.isActive, parentId: before.parentId },
      after: input,
      ip,
    });
    return row;
  }
}
