import type { PrismaClient } from '@bvsv/db';
import { shiftOccurrence, workDateOf, type NoticePayload } from '@bvsv/shared';
import { toTimes, ymd } from './day.js';

let testCache: { at: number; ids: Set<string> } | null = null;

/**
 * Chế độ kiểm thử toàn app: có ít nhất một mục tiêu thử đang bật. Khi đó chỉ mục tiêu thử được tạo và gửi
 * cảnh báo/thông báo, mục tiêu thật im lặng (đỡ spam lúc thử). Trả về tập mã mục tiêu thử, `null` = không ở chế độ thử.
 */
export async function testModeSites(db: PrismaClient, now = Date.now()): Promise<Set<string> | null> {
  if (!testCache || now - testCache.at > 5000) {
    const rows = await db.site.findMany({ where: { isTest: true }, select: { id: true } });
    testCache = { at: now, ids: new Set(rows.map((r) => r.id)) };
  }
  return testCache.ids.size ? testCache.ids : null;
}
/** Dùng cho test: quên kết quả đã nhớ. */
export function resetTestModeCache(): void {
  testCache = null;
}
/** Mục tiêu này có được tạo/gửi cảnh báo không (không ở chế độ thử, hoặc chính nó là mục tiêu thử). */
export async function alertsAllowed(db: PrismaClient, siteId: string | null | undefined): Promise<boolean> {
  const t = await testModeSites(db);
  return !t || !siteId || t.has(siteId);
}
import { sendPush, type PushResult } from './push.js';

const isoWeekday = (d: string): number => ((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const GRACE_MS = 60_000;

export interface EscalationConfig {
  /** Phút từ lúc mở cảnh báo (chưa ai nhận) tới khi báo cấp 2 / cấp 3. */
  level2AfterMin: number;
  level3AfterMin: number;
}
export const DEFAULT_ESCALATION: EscalationConfig = { level2AfterMin: 15, level3AfterMin: 30 };

/** Người nhận cảnh báo theo cấp: 1 = cán bộ được giao mục tiêu, 2 = hành chính chi nhánh, 3 = trưởng phòng/lãnh đạo. */
export async function recipientsOf(
  db: PrismaClient,
  siteId: string,
  level: number,
  now: Date,
): Promise<string[]> {
  const site = await db.site.findUnique({ where: { id: siteId }, select: { orgUnitId: true } });
  if (!site) return [];
  if (level === 1) {
    const today = dayDate(workDateOf(now));
    const rows = await db.userSite.findMany({
      where: {
        siteId,
        fromDate: { lte: today },
        OR: [{ toDate: null }, { toDate: { gte: today } }],
        user: { status: 'active' },
      },
      select: { userId: true },
    });
    return [...new Set(rows.map((r) => r.userId))];
  }
  const units = await db.orgUnit.findMany({ select: { id: true, parentId: true } });
  const parent = new Map(units.map((u) => [u.id, u.parentId]));
  const ancestors: string[] = [];
  for (let u: string | null | undefined = site.orgUnitId; u && !ancestors.includes(u); u = parent.get(u))
    ancestors.push(u);
  const codes = level === 2 ? ['hr_branch'] : ['hr_head', 'leadership'];
  const rows = await db.userRole.findMany({
    where: { orgUnitId: { in: ancestors }, role: { code: { in: codes } }, user: { status: 'active' } },
    select: { userId: true },
  });
  return [...new Set(rows.map((r) => r.userId))];
}

/**
 * Thêm tên mục tiêu/ca/nhân viên vào payload (chuông và push hiện chữ, không phải id). Thiếu thì để trống.
 */
export async function enrichNotice(db: PrismaClient, payload: NoticePayload): Promise<NoticePayload> {
  const p: NoticePayload & { shiftTemplateId?: string | null } = { ...payload };
  const [site, shift, emp] = await Promise.all([
    p.siteId && !p.siteName ? db.site.findUnique({ where: { id: p.siteId }, select: { name: true } }) : null,
    p.shiftTemplateId && !p.shiftName
      ? db.shiftTemplate.findUnique({ where: { id: p.shiftTemplateId }, select: { name: true } })
      : null,
    p.employeeId && !p.employeeName
      ? db.employee.findUnique({
          where: { id: p.employeeId },
          select: { person: { select: { fullName: true } } },
        })
      : null,
  ]);
  if (site) p.siteName = site.name;
  if (shift) p.shiftName = shift.name;
  if (emp) p.employeeName = emp.person.fullName;
  return p;
}

/**
 * Gửi thông báo: ghi chuông trong ứng dụng (`in_app`) rồi đẩy Web Push tới các máy đã bật (không chờ, không ném lỗi).
 * `awaitPush` để test/endpoint thử chờ kết quả đẩy.
 */
export async function notify(
  db: PrismaClient,
  userIds: string[],
  payload: NoticePayload & Record<string, unknown>,
  opts: { awaitPush?: boolean } = {},
): Promise<PushResult | null> {
  const to = [...new Set(userIds)];
  if (!to.length) return null;
  const sid = (payload as { siteId?: unknown }).siteId;
  if (typeof sid === 'string' && !(await alertsAllowed(db, sid))) return null;
  const full = await enrichNotice(db, payload).catch(() => payload);
  await db.notification.createMany({
    data: to.map((userId) => ({ userId, channel: 'in_app' as const, payload: full as never })),
  });
  const p = sendPush(db, to, full).catch(() => null);
  return opts.awaitPush ? p : null;
}

/**
 * Quét thủng vị trí (F-60): so định biên theo vị trí × ca với số người đang có mặt (đã vào, chưa ra) tại vị trí,
 * từ `checkin_to + 1 phút` đến hết ca. Mỗi (vị trí, ca, ngày) một cảnh báo (khóa duy nhất), cập nhật số phút thủng mỗi
 * lần quét, tự đóng khi đủ người. Cảnh báo đã đóng/bỏ qua thủ công không mở lại. Chạy lặp được.
 */
export async function scanPostGaps(
  db: PrismaClient,
  now: Date,
  opts: { siteId?: string } = {},
): Promise<{ opened: number; updated: number; resolved: number }> {
  const today = workDateOf(now);
  const dates = [workDateOf(new Date(now.getTime() - 86400_000)), today];
  const [reqs, templates] = await Promise.all([
    db.postRequirement.findMany({
      where: {
        fromDate: { lte: dayDate(today) },
        OR: [{ toDate: null }, { toDate: { gte: dayDate(dates[0] as string) } }],
        post: { site: { isActive: true }, ...(opts.siteId ? { siteId: opts.siteId } : {}) },
      },
      include: { post: { select: { id: true, siteId: true } } },
    }),
    db.shiftTemplate.findMany({ where: { isActive: true } }),
  ]);
  const tpl = new Map(templates.map((t) => [t.id, t]));

  type Group = {
    postId: string;
    siteId: string;
    shiftTemplateId: string;
    date: string;
    required: number;
    checkinTo: Date;
    endAt: Date;
  };
  const groups = new Map<string, Group>();
  const testSites = await testModeSites(db);
  for (const r of reqs) {
    if (testSites && !testSites.has(r.post.siteId)) continue; // chế độ thử: mục tiêu thật im lặng
    const t = tpl.get(r.shiftTemplateId);
    if (!t) continue;
    for (const date of dates) {
      const wd = (r.weekdays as number[]).includes(isoWeekday(date));
      if (!wd || ymd(r.fromDate) > date || (r.toDate && ymd(r.toDate) < date)) continue;
      const occ = shiftOccurrence(date, toTimes(t));
      if (now.getTime() < occ.checkinTo.getTime() + GRACE_MS || now >= occ.endAt) continue;
      const key = `${r.postId}|${r.shiftTemplateId}|${date}`;
      const g = groups.get(key);
      if (g) g.required += r.headcount;
      else
        groups.set(key, {
          postId: r.postId,
          siteId: r.post.siteId,
          shiftTemplateId: r.shiftTemplateId,
          date,
          required: r.headcount,
          checkinTo: occ.checkinTo,
          endAt: occ.endAt,
        });
    }
  }

  // Đang có mặt tại vị trí = ca (bất kỳ) có lượt vào còn hiệu lực, chưa có lượt ra. Giữ chốt xuyên giao ca 24h.
  const postIds = [...new Set([...groups.values()].map((g) => g.postId))];
  const onDuty = new Map<string, number>();
  if (postIds.length) {
    const entries = await db.rosterEntry.findMany({
      where: {
        postId: { in: postIds },
        status: 'planned',
        workDate: { gte: dayDate(dates[0] as string), lte: dayDate(today) },
      },
      select: { id: true, postId: true },
    });
    const events = entries.length
      ? await db.attendanceEvent.findMany({
          where: { rosterEntryId: { in: entries.map((e) => e.id) } },
          select: { id: true, rosterEntryId: true, kind: true, voidsEventId: true },
        })
      : [];
    const voided = new Set(
      events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId),
    );
    for (const e of entries) {
      const mine = events.filter((x) => x.rosterEntryId === e.id && x.kind !== 'void' && !voided.has(x.id));
      const inn = mine.some((x) => x.kind === 'in' || x.kind === 'adjust_in');
      const out = mine.some((x) => x.kind === 'out' || x.kind === 'adjust_out');
      if (inn && !out && e.postId) onDuty.set(e.postId, (onDuty.get(e.postId) ?? 0) + 1);
    }
  }

  const existing = await db.alert.findMany({
    where: {
      kind: 'post_gap',
      workDate: { in: dates.map(dayDate) },
      ...(opts.siteId ? { siteId: opts.siteId } : {}),
    },
  });
  const byKey = new Map(existing.map((a) => [`${a.postId}|${a.shiftTemplateId}|${ymd(a.workDate)}`, a]));
  let opened = 0;
  let updated = 0;
  let resolved = 0;
  for (const [key, g] of groups) {
    const present = onDuty.get(g.postId) ?? 0;
    const gap = g.required - present;
    const alert = byKey.get(key);
    const gapMinutes = Math.max(0, Math.round((now.getTime() - (g.checkinTo.getTime() + GRACE_MS)) / 60_000));
    if (gap > 0) {
      if (!alert) {
        const row = await db.alert.create({
          data: {
            kind: 'post_gap',
            siteId: g.siteId,
            postId: g.postId,
            workDate: dayDate(g.date),
            shiftTemplateId: g.shiftTemplateId,
            expected: g.required,
            actual: present,
            level: 1,
            status: 'open',
            openedAt: now,
            gapMinutes,
          },
        });
        await notify(db, await recipientsOf(db, g.siteId, 1, now), {
          kind: 'alert',
          alertId: row.id,
          alertKind: 'post_gap',
          level: 1,
          siteId: g.siteId,
          postId: g.postId,
          shiftTemplateId: g.shiftTemplateId,
          workDate: g.date,
          expected: g.required,
          actual: present,
        });
        opened++;
      } else if (alert.status === 'open' || alert.status === 'acknowledged') {
        await db.alert.update({
          where: { id: alert.id },
          data: { expected: g.required, actual: present, gapMinutes },
        });
        updated++;
      }
    } else if (alert && (alert.status === 'open' || alert.status === 'acknowledged')) {
      await db.alert.update({
        where: { id: alert.id },
        data: {
          status: 'resolved',
          resolvedAt: now,
          actual: present,
          gapMinutes,
          resolution: { auto: true, reason: 'Đã đủ người tại vị trí' },
        },
      });
      resolved++;
    }
  }
  return { opened, updated, resolved };
}

/** Thiếu check-out sau khi ca đã khóa (F-61 phụ): một cảnh báo mỗi người/ca, chờ đơn giải trình. */
export async function scanMissingCheckout(db: PrismaClient, now: Date): Promise<number> {
  const days = await db.attendanceDay.findMany({
    where: {
      status: 'missing_out',
      lockedAt: { not: null },
      workDate: { gte: new Date(now.getTime() - 5 * 86400_000) },
    },
    select: { employeeId: true, siteId: true, workDate: true, shiftTemplateId: true },
  });
  let n = 0;
  for (const d of days) {
    if (!(await alertsAllowed(db, d.siteId))) continue;
    const exists = await db.alert.findFirst({
      where: {
        kind: 'missing_checkout',
        employeeId: d.employeeId,
        siteId: d.siteId,
        workDate: d.workDate,
        shiftTemplateId: d.shiftTemplateId,
      },
      select: { id: true },
    });
    if (exists) continue;
    const row = await db.alert.create({
      data: {
        kind: 'missing_checkout',
        siteId: d.siteId,
        postId: null,
        employeeId: d.employeeId,
        workDate: d.workDate,
        shiftTemplateId: d.shiftTemplateId,
        level: 1,
        status: 'open',
        openedAt: now,
      },
    });
    await notify(db, await recipientsOf(db, d.siteId, 1, now), {
      kind: 'alert',
      alertId: row.id,
      alertKind: 'missing_checkout',
      level: 1,
      siteId: d.siteId,
      employeeId: d.employeeId,
      shiftTemplateId: d.shiftTemplateId,
      workDate: ymd(d.workDate),
    });
    n++;
  }
  return n;
}

/** Leo thang: cảnh báo chưa ai nhận (`open`) lên cấp 2 sau 15 phút, cấp 3 sau 30 phút (cấu hình được); báo cho người nhận cấp mới. */
export async function escalateAlerts(
  db: PrismaClient,
  now: Date,
  cfg: EscalationConfig = DEFAULT_ESCALATION,
): Promise<number> {
  const open = await db.alert.findMany({
    // Chấm ngoài bán kính và chấm mặt không khớp chỉ để hậu kiểm, không leo thang.
    where: {
      status: 'open',
      level: { lt: 3 },
      siteId: { not: null },
      kind: { notIn: ['out_of_geofence', 'face_mismatch', 'face_uncertain'] },
    },
  });
  let n = 0;
  for (const a of open) {
    const ageMin = (now.getTime() - a.openedAt.getTime()) / 60_000;
    const target = ageMin >= cfg.level3AfterMin ? 3 : ageMin >= cfg.level2AfterMin ? 2 : 1;
    if (target <= a.level) continue;
    // Cập nhật có điều kiện: hai tiến trình quét cùng lúc không báo trùng.
    const upd = await db.alert.updateMany({
      where: { id: a.id, status: 'open', level: a.level },
      data: { level: target },
    });
    if (upd.count !== 1) continue;
    await notify(db, await recipientsOf(db, a.siteId as string, target, now), {
      kind: 'alert',
      alertId: a.id,
      alertKind: a.kind,
      level: target,
      siteId: a.siteId,
      employeeId: a.employeeId,
      shiftTemplateId: a.shiftTemplateId,
      workDate: ymd(a.workDate),
      expected: a.expected,
      actual: a.actual,
      note: a.note ?? undefined,
      escalated: true,
    });
    n++;
  }
  return n;
}
