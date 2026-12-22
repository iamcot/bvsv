import type { PrismaClient } from '@bvsv/db';

/** Số chi nhánh khách 3 số: hậu tố sau dấu `-` của mã khách (MST chi nhánh, vd. 0100111948-027); không có thì 001. */
export function customerBranchNo(customerCode: string): string {
  return /-(\d{3})$/.exec(customerCode)?.[1] ?? '001';
}

/** 3 chữ cái từ tên nhóm khi chưa đặt mã ngắn: 3 chữ cái đầu không dấu, thiếu thì KHL. */
function groupFallback(name: string | undefined): string {
  const letters = (name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase();
  return letters.length >= 3 ? letters.slice(0, 3) : 'KHL';
}

/** Phần đầu mã mục tiêu: [mã ngắn đơn vị]-[mã ngắn nhóm khách]-[số chi nhánh khách]. */
export async function siteCodePrefix(
  db: PrismaClient,
  orgUnitId: string,
  customerId: string,
): Promise<string> {
  const [unit, customer] = await Promise.all([
    db.orgUnit.findUniqueOrThrow({ where: { id: orgUnitId }, select: { code: true, shortCode: true } }),
    db.customer.findUniqueOrThrow({
      where: { id: customerId },
      select: { code: true, group: { select: { name: true, shortCode: true } } },
    }),
  ]);
  const grp = customer.group?.shortCode ?? groupFallback(customer.group?.name);
  return `${unit.shortCode ?? unit.code}-${grp}-${customerBranchNo(customer.code)}`;
}

/** Mã kế tiếp: prefix + số thứ tự 2 số (01..99, quá 99 thì 100, 101...), tăng dần trong cùng prefix. */
export async function nextSiteCode(db: PrismaClient, orgUnitId: string, customerId: string): Promise<string> {
  const prefix = await siteCodePrefix(db, orgUnitId, customerId);
  const like = `${prefix}-%`;
  const from = prefix.length + 2;
  const [r] = await db.$queryRaw<{ n: bigint | number | null }[]>`
    SELECT MAX(CAST(SUBSTRING(code, ${from}) AS UNSIGNED)) AS n FROM sites
    WHERE code LIKE ${like} AND SUBSTRING(code, ${from}) REGEXP '^[0-9]{2,}$'`;
  return `${prefix}-${String(Number(r?.n ?? 0) + 1).padStart(2, '0')}`;
}
