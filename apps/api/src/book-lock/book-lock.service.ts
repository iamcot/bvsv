import { HttpException, Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
  BOOK_DOMAIN_LABEL,
  BOOK_LOCK_KEY,
  UNLOCK_DEFAULT_HOURS,
  dateKey,
  grantCovers,
  lockDateProblem,
  lockedPortion,
  monthRange,
  type BookDomain,
  type UnlockDecisionInput,
  type UnlockGrant,
  type UnlockRequestInput,
} from '@bvsv/shared';
import { AuditService } from '../audit/audit.service.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

function fail(code: string, message: string, status = 422): never {
  throw new HttpException({ code, message }, status);
}

const vn = (ymd: string) => ymd.split('-').reverse().join('/');
const toDate = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
const asDomains = (v: unknown): BookDomain[] => (Array.isArray(v) ? (v as BookDomain[]) : []);

/**
 * Khóa sổ dữ liệu. Mốc khóa nằm ở `settings.book_lock`; mọi dữ liệu có ngày <= mốc chỉ sửa được khi người sửa
 * có quyền mở khóa còn hạn (BookUnlockRequest đã duyệt) đúng nhóm nghiệp vụ và khoảng ngày.
 * Các nghiệp vụ gọi `assertEditable*` trước khi ghi.
 */
@Injectable()
export class BookLockService {
  constructor(private readonly audit: AuditService) {}
  private get db() {
    return getPrisma();
  }

  /** Mốc khóa hiện tại (YYYY-MM-DD) hoặc null. */
  async lockDate(): Promise<string | null> {
    const row = await this.db.setting.findUnique({ where: { key: BOOK_LOCK_KEY } });
    const v = (row?.value as { lockDate?: string | null } | null)?.lockDate;
    return v ?? null;
  }

  // ---- chặn ghi -------------------------------------------------------------------------------

  /**
   * Chặn sửa dữ liệu thuộc `domain` trong khoảng ngày [from, to] nếu chạm vùng đã khóa mà người sửa chưa được mở khóa.
   * `userIds`: những người có quyền mở khóa được tính (người sửa, và người lập đơn khi duyệt đơn).
   */
  async assertEditable(
    domain: BookDomain,
    from: Date | string,
    to: Date | string | null,
    userIds: string | readonly string[],
  ): Promise<void> {
    const lock = await this.lockDate();
    if (lock === null) return;
    const f = dateKey(from);
    const t = to === null ? f : dateKey(to);
    const part = lockedPortion(f, t < f ? f : t, lock);
    if (!part) return;
    const ids = typeof userIds === 'string' ? [userIds] : userIds;
    const grants = await this.activeGrants(ids);
    if (grantCovers(grants, ids, domain, part.from, part.to, new Date())) return;
    fail(
      'book_locked',
      `Dữ liệu ${part.from === part.to ? `ngày ${vn(part.from)}` : `${vn(part.from)} đến ${vn(part.to)}`} đã khóa sổ ` +
        `(đến hết ngày ${vn(lock)}). Xin mở khóa ở Quản trị hệ thống > Khóa sổ dữ liệu rồi sửa lại.`,
      423,
    );
  }

  /** Dữ liệu theo tháng "YYYY-MM": bị khóa khi tháng đó có ngày nằm trong vùng khóa. */
  async assertMonthEditable(
    domain: BookDomain,
    month: string,
    userIds: string | readonly string[],
  ): Promise<void> {
    const r = monthRange(month);
    await this.assertEditable(domain, r.from, r.to, userIds);
  }

  private async activeGrants(userIds: readonly string[]): Promise<UnlockGrant[]> {
    const rows = await this.db.bookUnlockRequest.findMany({
      where: { status: 'approved', requesterId: { in: [...userIds] }, expiresAt: { gt: new Date() } },
    });
    return rows.map((r) => ({
      requesterId: r.requesterId,
      domains: asDomains(r.domains),
      fromDate: dateKey(r.fromDate),
      toDate: dateKey(r.toDate),
      expiresAt: (r.expiresAt as Date).toISOString(),
    }));
  }

  // ---- mốc khóa -------------------------------------------------------------------------------

  async setLock(a: AuthContext, input: { lockDate: string; note?: string }, ip?: string) {
    const now = new Date();
    const problem = lockDateProblem(input.lockDate, now);
    if (problem) fail('invalid_lock_date', problem, 400);
    const prev = await this.lockDate();
    if (prev === input.lockDate) fail('unchanged', 'Mốc khóa sổ đang là ngày này rồi', 409);
    const lowering = prev !== null && input.lockDate < prev;
    if (lowering && !input.note?.trim()) fail('note_required', 'Hạ mốc khóa sổ phải ghi lý do', 400);
    await this.save(a, prev, input.lockDate, lowering ? 'lower' : 'lock', input.note, ip);
    return this.state();
  }

  async clearLock(a: AuthContext, note: string | undefined, ip?: string) {
    const prev = await this.lockDate();
    if (prev === null) fail('unchanged', 'Chưa có mốc khóa sổ', 409);
    if (!note?.trim()) fail('note_required', 'Bỏ khóa sổ phải ghi lý do', 400);
    await this.save(a, prev, null, 'clear', note, ip);
    return this.state();
  }

  private async save(
    a: AuthContext,
    prev: string | null,
    next: string | null,
    action: 'lock' | 'lower' | 'clear',
    note: string | undefined,
    ip?: string,
  ) {
    await this.db.$transaction(async (tx) => {
      await tx.setting.upsert({
        where: { key: BOOK_LOCK_KEY },
        create: { key: BOOK_LOCK_KEY, value: { lockDate: next }, updatedBy: a.user.id },
        update: { value: { lockDate: next }, updatedBy: a.user.id },
      });
      await tx.bookLockHistory.create({
        data: {
          action,
          previousDate: prev ? toDate(prev) : null,
          lockDate: next ? toDate(next) : null,
          note: note?.trim() || null,
          actorUserId: a.user.id,
        },
      });
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: `book_lock.${action}`,
      entity: 'setting',
      entityId: BOOK_LOCK_KEY,
      before: { lockDate: prev },
      after: { lockDate: next, note: note?.trim() || null },
      ip,
    });
  }

  async state() {
    const lockDate = await this.lockDate();
    const history = await this.db.bookLockHistory.findMany({ orderBy: { at: 'desc' }, take: 50 });
    const names = await this.names(history.map((h) => h.actorUserId));
    const active = await this.db.bookUnlockRequest.count({
      where: { status: 'approved', expiresAt: { gt: new Date() } },
    });
    const pending = await this.db.bookUnlockRequest.count({ where: { status: 'pending' } });
    return {
      lockDate,
      activeUnlocks: active,
      pendingRequests: pending,
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        previousDate: h.previousDate ? dateKey(h.previousDate) : null,
        lockDate: h.lockDate ? dateKey(h.lockDate) : null,
        note: h.note,
        actor: names.get(h.actorUserId) ?? null,
        at: h.at.toISOString(),
      })),
    };
  }

  // ---- yêu cầu mở khóa --------------------------------------------------------------------------

  async createRequest(a: AuthContext, input: UnlockRequestInput, ip?: string) {
    const lock = await this.lockDate();
    if (lock === null) fail('not_locked', 'Chưa khóa sổ, không cần xin mở khóa', 409);
    if (input.fromDate > lock)
      fail('not_locked', `Từ ngày ${vn(input.fromDate)} chưa khóa (mốc khóa là hết ngày ${vn(lock)})`, 400);
    const dup = await this.db.bookUnlockRequest.findFirst({
      where: { requesterId: a.user.id, status: 'pending' },
      select: { code: true },
    });
    if (dup) fail('duplicate', `Bạn đang có yêu cầu ${dup.code} chờ duyệt`, 409);
    const code = await this.newCode();
    const row = await this.db.bookUnlockRequest.create({
      data: {
        code,
        requesterId: a.user.id,
        domains: [...new Set(input.domains)],
        fromDate: toDate(input.fromDate),
        toDate: toDate(input.toDate),
        reason: input.reason,
        hours: input.hours ?? UNLOCK_DEFAULT_HOURS,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'book_unlock.request',
      entity: 'book_unlock_request',
      entityId: row.id,
      after: { code, ...input },
      ip,
    });
    return this.view(row);
  }

  private async newCode(): Promise<string> {
    const ym = new Date().toISOString().slice(2, 7).replace('-', '');
    for (;;) {
      const code = `MK${ym}-${randomBytes(3).toString('hex').toUpperCase()}`;
      if (!(await this.db.bookUnlockRequest.findUnique({ where: { code }, select: { id: true } })))
        return code;
    }
  }

  async cancelRequest(a: AuthContext, id: string, ip?: string) {
    const r = await this.mustFind(id);
    if (r.requesterId !== a.user.id) fail('forbidden', 'Chỉ người lập mới hủy được yêu cầu', 403);
    if (r.status !== 'pending') fail('not_pending', 'Yêu cầu không còn chờ duyệt', 409);
    const row = await this.db.bookUnlockRequest.update({ where: { id }, data: { status: 'cancelled' } });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'book_unlock.cancel',
      entity: 'book_unlock_request',
      entityId: id,
      ip,
    });
    return this.view(row);
  }

  /** Admin duyệt hoặc từ chối. Duyệt: mở khóa cho người xin trong `hours` giờ kể từ lúc duyệt. */
  async decide(a: AuthContext, id: string, input: UnlockDecisionInput, ip?: string) {
    const r = await this.mustFind(id);
    if (r.status !== 'pending') fail('not_pending', 'Yêu cầu không còn chờ duyệt', 409);
    if (!input.approve && !input.note?.trim()) fail('note_required', 'Từ chối phải ghi lý do', 400);
    const now = new Date();
    const hours = input.hours ?? r.hours;
    const row = await this.db.bookUnlockRequest.update({
      where: { id },
      data: {
        status: input.approve ? 'approved' : 'rejected',
        decidedBy: a.user.id,
        decidedAt: now,
        decisionNote: input.note?.trim() || null,
        expiresAt: input.approve ? new Date(now.getTime() + hours * 3_600_000) : null,
        hours,
      },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: input.approve ? 'book_unlock.approve' : 'book_unlock.reject',
      entity: 'book_unlock_request',
      entityId: id,
      before: { status: 'pending' },
      after: {
        status: row.status,
        hours,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        note: input.note ?? null,
      },
      ip,
    });
    return this.view(row);
  }

  /** Thu hồi một quyền mở khóa đang hiệu lực (xong việc sớm, hoặc cấp nhầm). */
  async revoke(a: AuthContext, id: string, ip?: string) {
    const r = await this.mustFind(id);
    if (r.status !== 'approved') fail('not_approved', 'Chỉ thu hồi được yêu cầu đã duyệt', 409);
    const row = await this.db.bookUnlockRequest.update({
      where: { id },
      data: { status: 'revoked', expiresAt: new Date() },
    });
    await this.audit.append({
      actorUserId: a.user.id,
      action: 'book_unlock.revoke',
      entity: 'book_unlock_request',
      entityId: id,
      ip,
    });
    return this.view(row);
  }

  /** Admin thấy tất cả; người khác chỉ thấy yêu cầu của mình. */
  async listRequests(a: AuthContext, all: boolean, status?: string) {
    const rows = await this.db.bookUnlockRequest.findMany({
      where: {
        ...(all ? {} : { requesterId: a.user.id }),
        ...(status === 'active'
          ? { status: 'approved', expiresAt: { gt: new Date() } }
          : status
            ? { status: status as 'pending' | 'approved' | 'rejected' | 'cancelled' | 'revoked' }
            : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const names = await this.names(
      rows.flatMap((r) => [r.requesterId, r.decidedBy].filter((x): x is string => !!x)),
    );
    return rows.map((r) => this.view(r, names));
  }

  private async mustFind(id: string) {
    const r = await this.db.bookUnlockRequest.findUnique({ where: { id } });
    if (!r) fail('not_found', 'Không tìm thấy yêu cầu mở khóa', 404);
    return r;
  }

  private async names(ids: string[]): Promise<Map<string, string>> {
    const rows = await this.db.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((u) => [u.id, u.fullName]));
  }

  private view(
    r: {
      id: string;
      code: string;
      requesterId: string;
      domains: unknown;
      fromDate: Date;
      toDate: Date;
      reason: string;
      hours: number;
      status: string;
      decidedBy: string | null;
      decidedAt: Date | null;
      decisionNote: string | null;
      expiresAt: Date | null;
      createdAt: Date;
    },
    names?: Map<string, string>,
  ) {
    const now = Date.now();
    const domains = asDomains(r.domains);
    return {
      id: r.id,
      code: r.code,
      requesterId: r.requesterId,
      requester: names?.get(r.requesterId) ?? null,
      domains,
      domainLabels: domains.map((d) => BOOK_DOMAIN_LABEL[d]),
      fromDate: dateKey(r.fromDate),
      toDate: dateKey(r.toDate),
      reason: r.reason,
      hours: r.hours,
      status: r.status,
      /** approved nhưng đã quá hạn */
      expired: r.status === 'approved' && !!r.expiresAt && r.expiresAt.getTime() <= now,
      decidedBy: r.decidedBy ? (names?.get(r.decidedBy) ?? null) : null,
      decidedAt: r.decidedAt?.toISOString() ?? null,
      decisionNote: r.decisionNote,
      expiresAt: r.expiresAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
    };
  }
}
