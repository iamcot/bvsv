import type { PrismaClient } from '@bvsv/db';
import type { NoticePayload } from '@bvsv/shared';
import { notify, recipientsOf } from './alerts.js';

/** Đơn vị và các đơn vị cha (từ dưới lên). */
export async function unitAncestors(db: PrismaClient, unitId: string): Promise<string[]> {
  const units = await db.orgUnit.findMany({ select: { id: true, parentId: true } });
  const parent = new Map(units.map((u) => [u.id, u.parentId]));
  const out: string[] = [];
  for (let u: string | null | undefined = unitId; u && !out.includes(u); u = parent.get(u)) out.push(u);
  return out;
}

/** Người giữ vai trò `roleCodes` ở đơn vị này hoặc đơn vị cha (đang hoạt động). */
export async function managersOfUnit(
  db: PrismaClient,
  unitId: string,
  roleCodes: string[],
): Promise<string[]> {
  const rows = await db.userRole.findMany({
    where: {
      orgUnitId: { in: await unitAncestors(db, unitId) },
      role: { code: { in: roleCodes } },
      user: { status: 'active' },
    },
    select: { userId: true },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

/** Người giữ vai trò toàn hệ thống (admin...), đang hoạt động. */
export async function usersWithRoles(db: PrismaClient, roleCodes: string[]): Promise<string[]> {
  const rows = await db.userRole.findMany({
    where: { role: { code: { in: roleCodes } }, user: { status: 'active' } },
    select: { userId: true },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

/** Cán bộ được giao mục tiêu (cấp 1 của cảnh báo). */
export const officersOfSite = (db: PrismaClient, siteId: string, now: Date): Promise<string[]> =>
  recipientsOf(db, siteId, 1, now);

/** Tài khoản gắn với nhân viên (để báo cho chính người đó). */
export async function accountsOfEmployees(db: PrismaClient, employeeIds: string[]): Promise<string[]> {
  if (!employeeIds.length) return [];
  const rows = await db.user.findMany({
    where: { employeeId: { in: employeeIds }, status: 'active' },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/**
 * Gửi thông báo sự kiện nghiệp vụ (`kind: 'event'`, `event` = tên sự kiện) cho nhiều nhóm người nhận,
 * bỏ người thực hiện. Không bao giờ ném lỗi: thông báo không được làm hỏng thao tác chính.
 */
export async function notifyEvent(
  db: PrismaClient,
  recipients: (string[] | Promise<string[]>)[],
  actorUserId: string | null,
  payload: NoticePayload & { event: string },
): Promise<void> {
  try {
    const lists = await Promise.all(recipients);
    const to = [...new Set(lists.flat())].filter((u) => u !== actorUserId);
    await notify(db, to, { ...payload, kind: 'event' });
  } catch {
    /* best effort */
  }
}
