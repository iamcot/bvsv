import type { Scope } from '@bvsv/shared';

/**
 * Điều kiện lọc Prisma theo phạm vi. Repository nghiệp vụ BẮT BUỘC nhận `Scope` và dùng các hàm này,
 * không có đường truy vấn không scope (ADR 0001 §3). Trả object thuần để không phụ thuộc kiểu sinh ra của Prisma.
 */
export function orgUnitWhere(scope: Scope) {
  return { id: { in: [...scope.unitIds] } };
}

/** Hợp đồng thấy được: chi nhánh Sao Vàng phụ trách (`orgUnitId`) thuộc phạm vi đơn vị của người dùng. */
export function contractWhere(scope: Scope) {
  return { orgUnitId: { in: [...scope.unitIds] } };
}

export function siteWhere(scope: Scope) {
  return { id: { in: [...scope.siteIds] } };
}

/** Nhân viên thấy được: thuộc đơn vị mình quản lý, hoặc biên chế/điều động tới mục tiêu trong phạm vi. */
export function employeeWhere(scope: Scope) {
  const sites = [...scope.siteIds];
  const day = new Date(Date.UTC(scope.at.getUTCFullYear(), scope.at.getUTCMonth(), scope.at.getUTCDate()));
  return {
    OR: [
      { orgUnitId: { in: [...scope.unitIds] } },
      {
        assignments: {
          some: {
            siteId: { in: sites },
            fromDate: { lte: day },
            OR: [{ toDate: null }, { toDate: { gte: day } }],
          },
        },
      },
      {
        dispatches: {
          some: {
            toSiteId: { in: sites },
            status: 'active' as const,
            fromAt: { lte: scope.at },
            toAt: { gt: scope.at },
          },
        },
      },
    ],
  };
}
