import { Injectable } from '@nestjs/common';
import { checkinWindow, isArrivalSource, shiftOccurrence, workDateOf } from '@bvsv/shared';
import { Clock } from '../common/clock.js';
import { found, fromDate, toDate } from '../common/http.js';
import { getPrisma } from '../prisma/prisma.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { toTimes } from './day.service.js';

const isoWeekday = (workDate: string): number => ((toDate(workDate).getUTCDay() + 6) % 7) + 1;
const LEAD_MS = 60 * 60_000;

export interface BoardPost {
  postId: string | null;
  name: string;
  /** Định biên (số người cần) theo post_requirements; null = chưa cấu hình. */
  required: number | null;
  rostered: number;
  checkedIn: number;
  checkedOut: number;
  /** required - checkedIn (chỉ khi có định biên), tối thiểu 0. */
  gap: number | null;
}

/** Bảng ca hiện tại của một mục tiêu: vị trí → định biên → ai đã vào/ra (màn hình chính của app chỉ huy). */
@Injectable()
export class BoardService {
  constructor(private readonly clock: Clock) {}
  private get db() {
    return getPrisma();
  }

  async board(a: AuthContext, siteId: string, q: { workDate?: string; shiftTemplateId?: string }) {
    const now = this.clock.now();
    if (!a.scope.siteIds.has(siteId)) found(null, 'Không tìm thấy mục tiêu');
    const site = found(
      await this.db.site.findUnique({
        where: { id: siteId },
        select: {
          id: true,
          code: true,
          name: true,
          isSingleGuard: true,
          lat: true,
          lng: true,
          radiusM: true,
        },
      }),
    );
    const today = workDateOf(now);
    const dates = q.workDate
      ? [q.workDate]
      : [-1, 0, 1].map((o) => workDateOf(new Date(toDate(today).getTime() + o * 86400_000)));
    const [posts, entries, reqs, templates] = await Promise.all([
      this.db.post.findMany({ where: { siteId }, orderBy: { sort: 'asc' } }),
      this.db.rosterEntry.findMany({
        where: {
          siteId,
          // Ca đã đổi người vẫn hiện (mờ) để cán bộ thấy ai nghỉ, ai trực thay.
          OR: [{ status: 'planned' }, { status: 'cancelled', absence: 'swapped' }],
          workDate: { in: dates.map(toDate) },
          ...(q.shiftTemplateId ? { shiftTemplateId: q.shiftTemplateId } : {}),
        },
        include: {
          employee: { select: { id: true, person: { select: { fullName: true, photoKey: true } } } },
          dispatch: {
            select: { id: true, status: true, fromSite: { select: { name: true } } },
          },
        },
      }),
      this.db.postRequirement.findMany({
        where: { post: { siteId }, ...(q.shiftTemplateId ? { shiftTemplateId: q.shiftTemplateId } : {}) },
      }),
      this.db.shiftTemplate.findMany({
        where: { isActive: true, ...(q.shiftTemplateId ? { id: q.shiftTemplateId } : {}) },
      }),
    ]);
    // Biên chế của mục tiêu (assignments) trong các ngày: ai chưa có ca này thì gợi ý xếp ca ngay trên trang trực ca.
    const assigned = await this.db.assignment.findMany({
      where: {
        siteId,
        fromDate: { lte: toDate(dates[dates.length - 1] as string) },
        OR: [{ toDate: null }, { toDate: { gte: toDate(dates[0] as string) } }],
        employee: { status: 'active' },
      },
      include: { employee: { select: { id: true, person: { select: { fullName: true, photoKey: true } } } } },
    });
    const busy = assigned.length
      ? await this.db.rosterEntry.findMany({
          where: {
            employeeId: { in: assigned.map((x) => x.employeeId) },
            status: 'planned',
            workDate: { in: dates.map(toDate) },
          },
          select: { employeeId: true, workDate: true, shiftTemplateId: true },
        })
      : [];
    // Yêu cầu xin người bù gần nhất của từng ca (để trang trực ca hiện trạng thái thay vì nút tạo mới).
    const requests = await this.db.alert.findMany({
      where: { kind: 'staff_request', siteId, workDate: { in: dates.map(toDate) } },
      orderBy: { openedAt: 'desc' },
    });
    const events = entries.length
      ? await this.db.attendanceEvent.findMany({
          where: { rosterEntryId: { in: entries.map((e) => e.id) } },
          orderBy: { serverAt: 'asc' },
        })
      : [];
    const voided = new Set(
      events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId as string),
    );
    const live = events.filter((e) => e.kind !== 'void' && !voided.has(e.id));

    const out = [];
    for (const date of dates) {
      for (const t of templates) {
        const occ = shiftOccurrence(date, toTimes(t));
        // Không chỉ định ca/ngày: lấy ca đang trong khung (từ 1 giờ trước khung vào đến giờ khóa).
        if (!q.workDate && !(now.getTime() >= occ.checkinFrom.getTime() - LEAD_MS && now <= occ.lockAt))
          continue;
        const rosterHere = entries.filter((e) => e.shiftTemplateId === t.id && fromDate(e.workDate) === date);
        const reqHere = reqs.filter((r) => {
          const wd = (r.weekdays as number[]).includes(isoWeekday(date));
          return (
            r.shiftTemplateId === t.id &&
            wd &&
            fromDate(r.fromDate)! <= date &&
            (!r.toDate || fromDate(r.toDate)! >= date)
          );
        });
        if (!rosterHere.length && !reqHere.length) continue;
        const stat = (e: (typeof rosterHere)[number]) => {
          const mine = live.filter((x) => x.rosterEntryId === e.id);
          const inEv = mine.filter((x) => x.kind === 'in' || x.kind === 'adjust_in').at(-1);
          const outEv = mine.filter((x) => x.kind === 'out' || x.kind === 'adjust_out').at(-1);
          // Lượt chấm ngoài bán kính: hiện dấu chấm than kèm khoảng cách lớn nhất.
          const far = [inEv, outEv]
            .map((x) => x?.flags as { list?: string[]; distanceM?: number | null } | null | undefined)
            .filter((f) => f?.list?.includes('out_of_geofence'))
            .map((f) => f?.distanceM ?? 0);
          return {
            // Chỉ lượt vào/ra gốc mới hủy được; lượt điều chỉnh (đơn giải trình) thì không.
            inEventId: inEv?.kind === 'in' ? inEv.id : null,
            outEventId: outEv?.kind === 'out' ? outEv.id : null,
            inAt: inEv?.serverAt ?? null,
            outAt: outEv?.serverAt ?? null,
            outOfRangeM: far.length ? Math.max(...far) : null,
          };
        };
        const people = rosterHere.map((e) => {
          const s = stat(e);
          return {
            rosterEntryId: e.id,
            employeeId: e.employee.id,
            fullName: e.employee.person.fullName,
            postId: e.postId,
            source: e.source,
            absence: e.absence,
            absenceNote: e.absenceNote,
            hasPhoto: Boolean(e.employee.person.photoKey),
            // Khung chấm vào riêng từng người (người điều động/trực thay được chấm lúc tới).
            canCheckIn: (() => {
              const w = checkinWindow(occ, e.source);
              return now >= w.from && now <= w.to && now <= occ.lockAt;
            })(),
            arrival: isArrivalSource(e.source),
            // Người được điều động tới: lệnh nào, từ mục tiêu nào.
            dispatch:
              e.source === 'dispatch' && e.dispatch
                ? {
                    id: e.dispatch.id,
                    status: e.dispatch.status,
                    fromSiteName: e.dispatch.fromSite?.name ?? null,
                  }
                : null,
            outOfRangeM: s.outOfRangeM,
            state: s.outAt ? ('out' as const) : s.inAt ? ('in' as const) : ('not_in' as const),
            /** Id lượt vào/ra gốc, để hoàn tác khi chấm nhầm (POST /attendance/events/:id/void). */
            inEventId: s.inEventId,
            outEventId: s.outEventId,
            inAt: s.inAt?.toISOString() ?? null,
            outAt: s.outAt?.toISOString() ?? null,
          };
        });
        const active = people.filter((x) => x.absence !== 'swapped');
        const rows: BoardPost[] = posts.map((p) => {
          const required = reqHere.filter((r) => r.postId === p.id).reduce((n, r) => n + r.headcount, 0);
          const hasReq = reqHere.some((r) => r.postId === p.id);
          // Mục tiêu chỉ có một vị trí: người chưa gán vị trí tính luôn cho vị trí đó.
          const mine = active.filter((x) => x.postId === p.id || (posts.length === 1 && !x.postId));
          const checkedIn = mine.filter((x) => x.state !== 'not_in').length;
          return {
            postId: p.id,
            name: p.name,
            required: hasReq ? required : null,
            rostered: mine.length,
            checkedIn,
            checkedOut: mine.filter((x) => x.state === 'out').length,
            gap: hasReq ? Math.max(0, required - checkedIn) : null,
          };
        });
        const loose = posts.length === 1 ? [] : people.filter((x) => !x.postId);
        if (loose.length) {
          const scheduled = loose.filter((x) => x.absence !== 'swapped');
          rows.push({
            postId: null,
            name: 'Chưa gán vị trí',
            required: null,
            rostered: scheduled.length,
            checkedIn: scheduled.filter((x) => x.state !== 'not_in').length,
            checkedOut: scheduled.filter((x) => x.state === 'out').length,
            gap: null,
          });
        }
        out.push({
          workDate: date,
          shift: { id: t.id, code: t.code, name: t.name, startTime: t.startTime, endTime: t.endTime },
          windows: {
            checkinFrom: occ.checkinFrom.toISOString(),
            checkinTo: occ.checkinTo.toISOString(),
            checkoutFrom: occ.checkoutFrom.toISOString(),
            checkoutTo: occ.checkoutTo.toISOString(),
            lockAt: occ.lockAt.toISOString(),
          },
          canCheckIn: now >= occ.checkinFrom && now <= occ.checkinTo,
          canCheckOut: now >= occ.checkoutFrom && now <= occ.checkoutTo,
          locked: now > occ.lockAt,
          posts: rows,
          people,
          unrostered: assigned
            .filter(
              (x) =>
                fromDate(x.fromDate)! <= date &&
                (!x.toDate || fromDate(x.toDate)! >= date) &&
                !busy.some(
                  (b) =>
                    b.employeeId === x.employeeId &&
                    b.shiftTemplateId === t.id &&
                    fromDate(b.workDate) === date,
                ),
            )
            .filter((x, i, arr) => arr.findIndex((y) => y.employeeId === x.employeeId) === i)
            .map((x) => ({
              employeeId: x.employeeId,
              fullName: x.employee.person.fullName,
              hasPhoto: Boolean(x.employee.person.photoKey),
              postId: x.postId,
            })),
          staffRequest: (() => {
            const r = requests.find((x) => x.shiftTemplateId === t.id && fromDate(x.workDate) === date);
            return r
              ? {
                  id: r.id,
                  status: r.status,
                  expected: r.expected,
                  assigned: ((r.resolution as { dispatchIds?: string[] } | null)?.dispatchIds ?? []).length,
                  note: r.note,
                }
              : null;
          })(),
        });
      }
    }
    out.sort((x, y) => x.windows.checkinFrom.localeCompare(y.windows.checkinFrom));
    return {
      site: {
        ...site,
        lat: site.lat === null ? null : Number(site.lat),
        lng: site.lng === null ? null : Number(site.lng),
      },
      serverNow: now.toISOString(),
      shifts: out,
    };
  }
}
