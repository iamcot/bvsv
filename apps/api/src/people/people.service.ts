import { Injectable } from '@nestjs/common';
import type { Scope } from '@bvsv/shared';
import { getPrisma } from '../prisma/prisma.js';
import { employeeWhere, orgUnitWhere } from '../scope/scope-where.js';

export interface PeopleQuery {
  q?: string;
  /** Mã đơn vị (chi nhánh Sao Vàng). */
  unit?: string;
  status?: 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby' | 'pending' | 'rejected';
  division?: 'guard' | 'office';
  page: number;
  pageSize: number;
}

export interface PersonRow {
  id: string;
  code: string;
  name: string;
  cccdLast4: string;
  phone: string | null;
  title: string | null;
  kind: 'official' | 'probation' | 'seasonal';
  division: 'guard' | 'office';
  status: 'active' | 'suspended' | 'resigned' | 'abandoned' | 'standby' | 'pending' | 'rejected';
  face: 'none' | 'registered';
  hasPhoto: boolean;
  unit: { code: string; name: string; region: string | null };
  /** Cán bộ nghiệp vụ phụ trách (tên). */
  officer: string | null;
  /** Mục tiêu đang biên chế (nếu có). */
  site: { name: string; group: string | null } | null;
}

@Injectable()
export class PeopleService {
  /** Danh sách nhân sự trong phạm vi. CCCD chỉ trả 4 số cuối; không bao giờ trả cccdEnc/địa chỉ. */
  async list(
    scope: Scope,
    query: PeopleQuery,
  ): Promise<{ total: number; divisions: { guard: number; office: number }; items: PersonRow[] }> {
    const prisma = getPrisma();
    const q = query.q?.trim();
    // Điều kiện chưa gồm khối, để đếm số người từng khối cho bộ lọc nhanh.
    const base = {
      AND: [
        employeeWhere(scope),
        ...(query.unit ? [{ orgUnit: { code: query.unit.toUpperCase() } }] : []),
        ...(query.status ? [{ status: query.status }] : []),
        ...(q
          ? [
              {
                OR: [
                  { person: { fullName: { contains: q } } },
                  { person: { phone: { contains: q } } },
                  { person: { cccdLast4: q } },
                  { staffNo: q },
                ],
              },
            ]
          : []),
      ],
    };
    const where = query.division ? { AND: [base, { division: query.division }] } : base;
    const [total, byDivision, rows] = await Promise.all([
      prisma.employee.count({ where }),
      prisma.employee.groupBy({ by: ['division'], where: base, _count: { _all: true } }),
      prisma.employee.findMany({
        where,
        orderBy: [{ person: { fullName: 'asc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          person: { select: { fullName: true, phone: true, cccdLast4: true, photoKey: true } },
          orgUnit: { select: { code: true, name: true, parent: { select: { name: true } } } },
          officer: { select: { person: { select: { fullName: true } } } },
          assignments: {
            where: { toDate: null },
            orderBy: { fromDate: 'desc' },
            take: 1,
            include: { site: { select: { name: true, customerBranch: { select: { name: true } } } } },
          },
        },
      }),
    ]);
    return {
      total,
      divisions: {
        guard: byDivision.find((d) => d.division === 'guard')?._count._all ?? 0,
        office: byDivision.find((d) => d.division === 'office')?._count._all ?? 0,
      },
      items: rows.map((e) => ({
        id: e.id,
        code: e.code,
        name: e.person.fullName,
        cccdLast4: e.person.cccdLast4,
        phone: e.person.phone,
        title: e.title,
        kind: e.kind,
        division: e.division,
        status: e.status,
        face: e.faceStatus === 'none' ? 'none' : 'registered',
        hasPhoto: Boolean(e.person.photoKey),
        unit: { code: e.orgUnit.code, name: e.orgUnit.name, region: e.orgUnit.parent?.name ?? null },
        officer: e.officer?.person.fullName ?? null,
        site: e.assignments[0]
          ? { name: e.assignments[0].site.name, group: e.assignments[0].site.customerBranch?.name ?? null }
          : null,
      })),
    };
  }

  /** Chi nhánh trong phạm vi, cho bộ lọc. */
  async units(scope: Scope): Promise<{ code: string; name: string; region: string | null }[]> {
    const rows = await getPrisma().orgUnit.findMany({
      where: { AND: [orgUnitWhere(scope), { kind: 'branch' }] },
      orderBy: { code: 'asc' },
      select: { code: true, name: true, parent: { select: { name: true } } },
    });
    return rows.map((u) => ({ code: u.code, name: u.name, region: u.parent?.name ?? null }));
  }
}
