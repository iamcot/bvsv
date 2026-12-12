import type { PrismaClient } from '@bvsv/db';
import { workDateOf } from '@bvsv/shared';
import { alertsAllowed, notify, recipientsOf } from './alerts.js';
import { ymd } from './day.js';

const dayDate = (d: string): Date => new Date(`${d}T00:00:00.000Z`);
const HOUR = 3600_000;
const envInt = (v: string | undefined, d: number): number => (v && Number(v) > 0 ? Number(v) : d);

export interface ExtraAlertConfig {
  /** Số lượt chấm chọn tay trong một ngày của một người chấm bị coi là bất thường. */
  manualHeavyPerDay: number;
  /** Số ca liên tiếp vắng mặt (không giải trình) nghi bỏ việc. */
  abandonDays: number;
}
export const extraAlertConfig = (env: NodeJS.ProcessEnv = process.env): ExtraAlertConfig => ({
  manualHeavyPerDay: envInt(env.ALERT_MANUAL_HEAVY_PER_DAY, 8),
  abandonDays: envInt(env.ALERT_ABANDON_DAYS, 3),
});

type Flags = { list?: string[] } | null;
const hasFlag = (flags: unknown, f: string): boolean => {
  const l = (flags as Flags)?.list;
  return Array.isArray(l) && l.includes(f);
};

/**
 * Các cảnh báo phụ (F-61): chấm ngoài vùng, chấm vào hai mục tiêu cùng lúc, cán bộ chọn tay quá nhiều, nghi bỏ việc.
 * Mỗi loại một cảnh báo cho mỗi (người, ngày) nên quét lại không trùng; cảnh báo đã đóng không mở lại.
 * Trả số cảnh báo mới theo loại.
 */
export async function scanSecondaryAlerts(
  db: PrismaClient,
  now: Date,
  cfg: ExtraAlertConfig = extraAlertConfig(),
): Promise<
  Record<'out_of_geofence' | 'double_checkin' | 'officer_manual_heavy' | 'abandon_suspect', number>
> {
  const out = { out_of_geofence: 0, double_checkin: 0, officer_manual_heavy: 0, abandon_suspect: 0 };
  const open = async (
    kind: keyof typeof out,
    data: {
      siteId: string;
      employeeId?: string | null;
      workDate: string;
      createdBy?: string | null;
      note?: string;
    },
    level: 1 | 2,
  ) => {
    if (!(await alertsAllowed(db, data.siteId))) return;
    const row = await db.alert.create({
      data: {
        kind,
        siteId: data.siteId,
        employeeId: data.employeeId ?? null,
        workDate: dayDate(data.workDate),
        createdBy: data.createdBy ?? null,
        note: data.note ?? null,
        level,
        status: 'open',
        openedAt: now,
      },
    });
    await notify(db, await recipientsOf(db, data.siteId, level, now), {
      kind: 'alert',
      alertId: row.id,
      alertKind: kind,
      level,
      siteId: data.siteId,
      employeeId: data.employeeId ?? undefined,
      workDate: data.workDate,
    });
    out[kind]++;
  };

  const since = new Date(now.getTime() - 36 * HOUR);
  const events = await db.attendanceEvent.findMany({
    where: { serverAt: { gte: since } },
    select: {
      id: true,
      employeeId: true,
      siteId: true,
      kind: true,
      method: true,
      serverAt: true,
      actorUserId: true,
      flags: true,
      voidsEventId: true,
    },
    orderBy: { serverAt: 'asc' },
  });
  const voided = new Set(
    events.filter((e) => e.kind === 'void' && e.voidsEventId).map((e) => e.voidsEventId),
  );
  const valid = events.filter((e) => e.kind !== 'void' && !voided.has(e.id));

  // 1) Chấm ngoài vùng định vị (cờ do API gắn lúc chấm).
  for (const e of valid) {
    if (!(e.kind === 'in' || e.kind === 'out') || !hasFlag(e.flags, 'out_of_geofence')) continue;
    const workDate = workDateOf(e.serverAt);
    const exists = await db.alert.findFirst({
      where: {
        kind: 'out_of_geofence',
        employeeId: e.employeeId,
        siteId: e.siteId,
        workDate: dayDate(workDate),
      },
      select: { id: true },
    });
    if (!exists) await open('out_of_geofence', { siteId: e.siteId, employeeId: e.employeeId, workDate }, 1);
  }

  // 2) Cùng một người "vào" ở hai mục tiêu khác nhau trong vòng 12 giờ (chưa hủy).
  const ins = valid.filter((e) => e.kind === 'in');
  const byEmp = new Map<string, typeof ins>();
  for (const e of ins) byEmp.set(e.employeeId, [...(byEmp.get(e.employeeId) ?? []), e]);
  for (const [employeeId, list] of byEmp) {
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1]!;
      const b = list[i]!;
      if (a.siteId === b.siteId || b.serverAt.getTime() - a.serverAt.getTime() > 12 * HOUR) continue;
      const workDate = workDateOf(b.serverAt);
      const exists = await db.alert.findFirst({
        where: { kind: 'double_checkin', employeeId, workDate: dayDate(workDate) },
        select: { id: true },
      });
      if (!exists) await open('double_checkin', { siteId: b.siteId, employeeId, workDate }, 1);
    }
  }

  // 3) Người chấm chọn tay quá nhiều trong ngày.
  const manual = new Map<string, { n: number; bySite: Map<string, number> }>();
  for (const e of valid) {
    if (e.method !== 'manual' || !(e.kind === 'in' || e.kind === 'out')) continue;
    const key = `${e.actorUserId}|${workDateOf(e.serverAt)}`;
    const g = manual.get(key) ?? { n: 0, bySite: new Map() };
    g.n++;
    g.bySite.set(e.siteId, (g.bySite.get(e.siteId) ?? 0) + 1);
    manual.set(key, g);
  }
  for (const [key, g] of manual) {
    if (g.n < cfg.manualHeavyPerDay) continue;
    const [actor, workDate] = key.split('|') as [string, string];
    const exists = await db.alert.findFirst({
      where: { kind: 'officer_manual_heavy', createdBy: actor, workDate: dayDate(workDate) },
      select: { id: true },
    });
    if (exists) continue;
    const siteId = [...g.bySite.entries()].sort((x, y) => y[1] - x[1])[0]![0];
    await open(
      'officer_manual_heavy',
      { siteId, createdBy: actor, workDate, note: `${g.n} lượt chấm chọn tay trong ngày` },
      2,
    );
  }

  // 4) Nghi bỏ việc: N ca đã khóa liên tiếp ở trạng thái vắng, nhân viên còn đang làm.
  const absDays = await db.attendanceDay.findMany({
    where: {
      workDate: { gte: dayDate(workDateOf(new Date(now.getTime() - 14 * 24 * HOUR))) },
      lockedAt: { not: null },
      employee: { status: 'active' },
    },
    select: { employeeId: true, siteId: true, workDate: true, status: true },
    orderBy: { workDate: 'desc' },
  });
  const byEmployee = new Map<string, typeof absDays>();
  for (const d of absDays) byEmployee.set(d.employeeId, [...(byEmployee.get(d.employeeId) ?? []), d]);
  for (const [employeeId, days] of byEmployee) {
    let streak = 0;
    for (const d of days) {
      if (d.status !== 'absent') break;
      streak++;
    }
    if (streak < cfg.abandonDays) continue;
    const first = days[streak - 1]!; // ngày vắng sớm nhất của chuỗi
    const latest = days[0]!;
    const exists = await db.alert.findFirst({
      where: { kind: 'abandon_suspect', employeeId, workDate: { gte: first.workDate } },
      select: { id: true },
    });
    if (!exists)
      await open(
        'abandon_suspect',
        {
          siteId: latest.siteId,
          employeeId,
          workDate: ymd(latest.workDate),
          note: `Vắng ${streak} ca liên tiếp`,
        },
        2,
      );
  }
  return out;
}

/** Nhắc cán bộ phụ trách khi phiếu bàn giao ca quá `afterMin` phút chưa được xác nhận (mỗi phiếu nhắc một lần). */
export async function remindUnconfirmedHandovers(
  db: PrismaClient,
  now: Date,
  afterMin = 30,
): Promise<number> {
  const rows = await db.shiftHandover.findMany({
    where: {
      status: 'draft',
      remindedAt: null,
      createdAt: { lte: new Date(now.getTime() - afterMin * 60_000) },
    },
    select: { id: true, siteId: true, workDate: true },
  });
  let n = 0;
  for (const h of rows) {
    const claimed = await db.shiftHandover.updateMany({
      where: { id: h.id, remindedAt: null },
      data: { remindedAt: now },
    });
    if (claimed.count !== 1) continue;
    await notify(db, await recipientsOf(db, h.siteId, 1, now), {
      kind: 'handover_unconfirmed',
      handoverId: h.id,
      siteId: h.siteId,
      workDate: ymd(h.workDate),
    } as never);
    n++;
  }
  return n;
}

/**
 * Nhắc khi phản ánh khách hàng quá `afterHours` giờ chưa được xử lý (còn `open`): báo cán bộ phụ trách mục tiêu,
 * mỗi phản ánh một lần.
 */
export async function remindUnresolvedComplaints(
  db: PrismaClient,
  now: Date,
  afterHours = 24,
): Promise<number> {
  const rows = await db.customerComplaint.findMany({
    where: {
      status: 'open',
      remindedAt: null,
      createdAt: { lte: new Date(now.getTime() - afterHours * HOUR) },
    },
    select: { id: true, siteId: true, receivedOn: true, site: { select: { name: true } } },
  });
  let n = 0;
  for (const c of rows) {
    const claimed = await db.customerComplaint.updateMany({
      where: { id: c.id, remindedAt: null, status: 'open' },
      data: { remindedAt: now },
    });
    if (claimed.count !== 1) continue;
    await notify(db, await recipientsOf(db, c.siteId, 2, now), {
      kind: 'complaint_unresolved',
      complaintId: c.id,
      siteId: c.siteId,
      siteName: c.site.name,
      workDate: ymd(c.receivedOn),
    } as never);
    n++;
  }
  return n;
}
