import { Injectable } from '@nestjs/common';
import { workDateOf } from '@bvsv/shared';
import { Clock } from '../common/clock.js';
import { fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';

const DAY = 86400_000;
const MAX = 500;

/**
 * "Nhân viên của tôi" cho cán bộ chỉ huy: nhân viên đang biên chế tại các mục tiêu mình phụ trách (và chính mình),
 * kèm lịch ca 2 tuần tới và đơn nghỉ/đổi ca đang chờ duyệt. Không trả số CCCD/mã nhân viên.
 */
@Injectable()
export class StaffService {
  constructor(private readonly clock: Clock) {}
  private get db() {
    return getPrisma();
  }

  async mine(a: AuthContext, q: { siteId?: string; days: number }) {
    const now = this.clock.now();
    const today = workDateOf(now);
    const todayD = toDate(today);
    const from = new Date(todayD.getTime() - DAY);
    const to = new Date(todayD.getTime() + (q.days - 1) * DAY);
    const siteIds = q.siteId ? (a.scope.siteIds.has(q.siteId) ? [q.siteId] : []) : [...a.scope.siteIds];
    const self = (await this.db.user.findUnique({ where: { id: a.user.id }, select: { employeeId: true } }))
      ?.employeeId;
    const active = {
      siteId: { in: siteIds },
      fromDate: { lte: todayD },
      OR: [{ toDate: null }, { toDate: { gte: todayD } }],
    };
    const [sites, emps] = await Promise.all([
      this.db.site.findMany({
        where: { id: { in: [...a.scope.siteIds] } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: 300,
      }),
      this.db.employee.findMany({
        where: {
          status: 'active',
          OR: [{ assignments: { some: active } }, ...(self && !q.siteId ? [{ id: self }] : [])],
        },
        select: {
          id: true,
          title: true,
          person: { select: { fullName: true, phone: true, photoKey: true } },
          assignments: {
            where: active,
            select: { siteId: true, site: { select: { name: true } } },
          },
        },
        orderBy: { person: { fullName: 'asc' } },
        take: MAX + 1,
      }),
    ]);
    const list = emps.slice(0, MAX);
    const ids = list.map((e) => e.id);
    const [roster, pending] = await Promise.all([
      this.db.rosterEntry.findMany({
        where: {
          employeeId: { in: ids },
          workDate: { gte: from, lte: to },
          OR: [{ status: 'planned' }, { status: 'cancelled', absence: 'swapped' }],
        },
        select: {
          id: true,
          employeeId: true,
          workDate: true,
          siteId: true,
          source: true,
          status: true,
          absence: true,
          absenceNote: true,
          site: { select: { name: true } },
          shiftTemplate: { select: { id: true, name: true, startTime: true, endTime: true } },
        },
        orderBy: [{ workDate: 'asc' }, { shiftTemplateId: 'asc' }],
      }),
      this.db.correctionRequest.findMany({
        where: { employeeId: { in: ids }, status: 'pending', type: { in: ['leave', 'swap'] } },
        select: { id: true, code: true, type: true, employeeId: true, workDate: true, toDate: true },
      }),
    ]);
    return {
      from: fromDate(from),
      to: fromDate(to),
      today,
      selfEmployeeId: self ?? null,
      truncated: emps.length > MAX,
      sites,
      items: list.map((e) => ({
        id: e.id,
        fullName: e.person.fullName,
        title: e.title,
        phone: e.person.phone,
        hasPhoto: Boolean(e.person.photoKey),
        self: e.id === self,
        assignments: e.assignments.map((x) => ({
          siteId: x.siteId,
          siteName: x.site.name,
        })),
        shifts: roster
          .filter((r) => r.employeeId === e.id)
          .map((r) => ({
            id: r.id,
            workDate: fromDate(r.workDate),
            siteId: r.siteId,
            siteName: r.site.name,
            shift: r.shiftTemplate,
            source: r.source,
            status: r.status,
            absence: r.absence,
            absenceNote: r.absenceNote,
          })),
        pending: pending
          .filter((p) => p.employeeId === e.id)
          .map((p) => ({
            id: p.id,
            code: p.code,
            type: p.type,
            workDate: fromDate(p.workDate),
            toDate: p.toDate ? fromDate(p.toDate) : null,
          })),
      })),
    };
  }
}
