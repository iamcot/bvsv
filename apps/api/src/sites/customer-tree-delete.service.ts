import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { found } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import { AuthContextService, type AuthContext } from '../scope/auth-context.service.js';
import { SitesService } from './sites.service.js';

export type DeleteKind = 'group' | 'customer' | 'branch' | 'site';

export interface LinkedContract {
  id: string;
  number: string;
  status: string;
  customerName: string;
}
export interface DeletePreview {
  kind: DeleteKind;
  id: string;
  /** Chuỗi phải gõ lại để xác nhận: mã (mục tiêu/khách/chi nhánh) hoặc tên (nhóm). */
  confirmText: string;
  name: string;
  /** Số node sẽ bị xóa theo từng cấp (gồm chính node này). */
  nodes: { groups: number; customers: number; branches: number; sites: number };
  /** Hợp đồng còn liên kết với node hoặc node con: có thì không xóa. */
  contracts: LinkedContract[];
  /** Dữ liệu sẽ xóa kèm, gộp theo loại. */
  items: { label: string; rows: number; unassign?: boolean }[];
  /** Lý do chặn (lượt chấm công, công đã khóa, nghiệm thu đã duyệt...). */
  blockers: string[];
  canDelete: boolean;
}

/**
 * Xóa node bất kỳ của cây khách hàng (nhóm, khách, chi nhánh khách, mục tiêu) kèm dữ liệu con.
 * Chỉ quản trị viên. Chặn khi còn liên kết hợp đồng hoặc có dữ liệu bất biến (xem `SitesService.siteDeleteInfo`).
 */
@Injectable()
export class CustomerTreeDeleteService {
  constructor(
    private readonly audit: AuditService,
    private readonly sites: SitesService,
    private readonly contexts: AuthContextService,
  ) {}
  private get db() {
    return getPrisma();
  }

  private requireAdmin(a: AuthContext) {
    if (!a.permissions.includes('*'))
      throw new ForbiddenException('Chỉ quản trị viên được xóa node kèm dữ liệu liên quan');
  }

  /** Gom node và con cháu: danh sách mục tiêu, chi nhánh, khách cần xóa. */
  private async collect(kind: DeleteKind, id: string) {
    const db = this.db;
    let name: string;
    let confirmText: string;
    let customerIds: string[] = [];
    let branchIds: string[] = [];
    let siteWhere: object;
    let contractWhere: object;
    let groupId: string | null = null;
    if (kind === 'group') {
      const g = found(await db.customerGroup.findUnique({ where: { id } }));
      name = confirmText = g.name;
      groupId = g.id;
      customerIds = (await db.customer.findMany({ where: { groupId: id }, select: { id: true } })).map(
        (c) => c.id,
      );
      branchIds = (
        await db.customerBranch.findMany({ where: { customerId: { in: customerIds } }, select: { id: true } })
      ).map((b) => b.id);
      siteWhere = { customerId: { in: customerIds } };
      contractWhere = { customerId: { in: customerIds } };
    } else if (kind === 'customer') {
      const c = found(await db.customer.findUnique({ where: { id } }));
      name = c.name;
      confirmText = c.code;
      customerIds = [id];
      branchIds = (await db.customerBranch.findMany({ where: { customerId: id }, select: { id: true } })).map(
        (b) => b.id,
      );
      siteWhere = { customerId: id };
      contractWhere = { customerId: id };
    } else if (kind === 'branch') {
      const b = found(await db.customerBranch.findUnique({ where: { id } }));
      name = b.name;
      confirmText = b.code;
      branchIds = [id];
      siteWhere = { customerBranchId: id };
      contractWhere = { customerBranchId: id };
    } else {
      const s = found(await db.site.findUnique({ where: { id } }));
      name = s.name;
      confirmText = s.code;
      siteWhere = { id };
      contractWhere = { id: '' };
    }
    const siteIds = (await db.site.findMany({ where: siteWhere, select: { id: true } })).map((s) => s.id);
    const contracts = await db.contract.findMany({
      where: { OR: [contractWhere, { lines: { some: { siteId: { in: siteIds } } } }] },
      select: { id: true, number: true, status: true, customer: { select: { name: true } } },
      orderBy: { number: 'asc' },
      take: 100,
    });
    return { name, confirmText, groupId, customerIds, branchIds, siteIds, contracts };
  }

  async preview(a: AuthContext, kind: DeleteKind, id: string): Promise<DeletePreview> {
    this.requireAdmin(a);
    const t = await this.collect(kind, id);
    const items = new Map<string, { rows: number; unassign?: boolean }>();
    const blockers = new Set<string>();
    for (const sid of t.siteIds) {
      const info = await this.sites.siteDeleteInfo(sid);
      for (const i of info.items)
        items.set(i.label, { rows: (items.get(i.label)?.rows ?? 0) + i.rows, unassign: i.unassign });
      // Chỉ gom nội dung chặn theo loại (bỏ mã mục tiêu) để hộp thoại gọn khi có hàng trăm mục tiêu.
      for (const b of info.blockers) blockers.add(kind === 'site' ? b : `${b} — tại ${info.code}`);
    }
    const contracts: LinkedContract[] = t.contracts.map((c) => ({
      id: c.id,
      number: c.number,
      status: c.status,
      customerName: c.customer.name,
    }));
    return {
      kind,
      id,
      confirmText: t.confirmText,
      name: t.name,
      nodes: {
        groups: kind === 'group' ? 1 : 0,
        customers: t.customerIds.length,
        branches: t.branchIds.length,
        sites: t.siteIds.length,
      },
      contracts,
      items: [...items].map(([label, v]) => ({
        label,
        rows: v.rows,
        ...(v.unassign ? { unassign: true } : {}),
      })),
      blockers: [...blockers].slice(0, 20),
      canDelete: contracts.length === 0 && blockers.size === 0,
    };
  }

  async remove(a: AuthContext, kind: DeleteKind, id: string, confirm: string, ip?: string) {
    const p = await this.preview(a, kind, id);
    if (p.contracts.length)
      throw new ConflictException({
        code: 'has_contracts',
        message: `Còn liên kết ${p.contracts.length} hợp đồng (${p.contracts
          .slice(0, 5)
          .map((c) => c.number)
          .join(', ')}). Gỡ mục tiêu khỏi hợp đồng trước.`,
      });
    if (p.blockers.length)
      throw new ConflictException({
        code: 'force_blocked',
        message: `Không xóa được: ${p.blockers.slice(0, 5).join('; ')}.`,
      });
    if (confirm.trim().toUpperCase() !== p.confirmText.toUpperCase())
      throw new ConflictException({
        code: 'confirm_mismatch',
        message: `Gõ đúng "${p.confirmText}" để xác nhận.`,
      });
    const t = await this.collect(kind, id);
    await this.db.$transaction(
      async (tx) => {
        for (const sid of t.siteIds) await this.sites.deleteSiteDataTx(tx, sid);
        if (kind === 'branch' || kind === 'customer' || kind === 'group') {
          await tx.customerBranch.deleteMany({ where: { id: { in: t.branchIds } } });
        }
        if (kind === 'customer' || kind === 'group')
          await tx.customer.deleteMany({ where: { id: { in: t.customerIds } } });
        if (kind === 'group') await tx.customerGroup.delete({ where: { id } });
      },
      { timeout: 120_000 },
    );
    await this.contexts.invalidateAll();
    await this.audit.append({
      actorUserId: a.user.id,
      action: `customer_tree.force_delete.${kind}`,
      entity: kind === 'group' ? 'customer_group' : kind === 'branch' ? 'customer_branch' : kind,
      entityId: id,
      before: { name: p.name, code: p.confirmText, nodes: p.nodes, deleted: p.items },
      ip,
    });
    return { ok: true, nodes: p.nodes, deleted: p.items };
  }
}
