import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanSecondaryAlerts } from '@bvsv/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, MemoryKv } from '../common/kv.js';
import { closePrisma } from '../prisma/prisma.js';
import { hasDb, PASSWORD, seedFixture, type Fixture } from '../test-support/db-fixture.js';

const cfg: AuthConfig = {
  jwtSecret: 'test-secret-test-secret-test-secret!!',
  accessTtlSec: 86400,
  refreshTtlSec: 3600,
  maxFailedLogins: 50,
  lockoutSec: 60,
  secureCookie: false,
};
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const NOW = new Date('2026-12-11T05:00:00Z'); // 12:00 giờ VN ngày 2026-12-11
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000);

describe.skipIf(!hasDb)('extra reports + secondary alerts (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const get = async (u: string, url: string) => {
    if (!tokens.has(u))
      tokens.set(
        u,
        (
          await request(app.getHttpServer())
            .post('/auth/login')
            .send({ username: u, password: PASSWORD })
            .expect(200)
        ).body.accessToken,
      );
    return request(app.getHttpServer())
      .get(url)
      .set({ Authorization: `Bearer ${tokens.get(u)}` });
  };
  let key = 0;
  const ev = (
    employee: string,
    site: string,
    kind: 'in' | 'out',
    at: Date,
    extra: { method?: 'qr' | 'manual'; flags?: string[]; actor?: string; roster?: string } = {},
  ) =>
    fx.db.attendanceEvent.create({
      data: {
        employeeId: id(employee),
        siteId: id(site),
        kind,
        method: extra.method ?? 'qr',
        serverAt: at,
        actorUserId: id(extra.actor ?? 'u_off1'),
        flags: { list: extra.flags ?? [] },
        rosterEntryId: extra.roster ?? null,
        idempotencyKey: `extra-report-key-${++key}-xxxxxxxxxxxx`,
      },
    });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    const { db } = fx;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'NGAY12',
        name: 'Ngày 12h',
        startTime: '07:00',
        endTime: '19:00',
        crossesMidnight: false,
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '06:00',
        checkinTo: '08:00',
        checkoutFrom: '18:30',
        checkoutTo: '20:30',
        lockAfterMin: 120,
      },
    });
    fx.ids.shift = shift.id;
    const p1 = await db.post.create({ data: { siteId: id('s1'), name: 'Cổng chính' } });
    const p3 = await db.post.create({ data: { siteId: id('s3'), name: 'Kho' } });
    fx.ids.p1 = p1.id;
    fx.ids.p3 = p3.id;
    const from = d('2026-01-01');
    await db.postRequirement.createMany({
      data: [
        {
          postId: p1.id,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: 2,
          fromDate: from,
        },
        {
          postId: p3.id,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: 1,
          fromDate: from,
        },
      ],
    });
    const entry = async (emp: string, site: string, post: string, date: string) =>
      db.rosterEntry.create({
        data: {
          employeeId: id(emp),
          siteId: id(site),
          postId: post,
          shiftTemplateId: shift.id,
          workDate: d(date),
        },
      });
    const r1 = await entry('e1', 's1', p1.id, '2026-12-10');
    await entry('e2', 's1', p1.id, '2026-12-10');
    await entry('e5', 's1', p1.id, '2026-12-10');
    await entry('e3', 's3', p3.id, '2026-12-10');
    await ev('e1', 's1', 'in', new Date('2026-12-10T00:10:00Z'), { roster: r1.id });

    // điều động tăng cường
    const dispatch = (emp: string, to: string, from_: string, status: 'active' | 'draft' | 'cancelled') =>
      db.dispatch.create({
        data: {
          employeeId: id(emp),
          toSiteId: id(to),
          fromSiteId: id('s3'),
          fromAt: new Date(from_),
          toAt: new Date(new Date(from_).getTime() + 12 * 3600_000),
          status,
          requestedBy: id('u_hr1'),
          reason: 'tăng cường',
        },
      });
    await dispatch('e3', 's1', '2026-12-10T00:00:00Z', 'active');
    await dispatch('e2', 's1', '2026-12-10T00:00:00Z', 'draft');
    await dispatch('e5', 's1', '2026-12-12T00:00:00Z', 'active'); // ngoài kỳ khi lọc
    await dispatch('e1', 's1', '2026-12-10T00:00:00Z', 'cancelled');

    // biến động nhân sự
    const periods = await db.employmentPeriod.findMany({ where: { employeeId: id('e2') } });
    await db.employmentPeriod.update({
      where: { id: periods[0]!.id },
      data: { endDate: d('2026-12-05'), endReason: 'resigned' },
    });
    await db.employmentPeriod.create({ data: { employeeId: id('e2'), startDate: d('2026-12-08') } });
    await db.employmentPeriod.create({ data: { employeeId: id('e4'), startDate: d('2026-12-03') } }); // chi nhánh 3
    await db.assignment.create({
      data: { employeeId: id('e1'), siteId: id('s2'), fromDate: d('2026-12-09') },
    });

    // công ngày vi phạm
    const day = (
      emp: string,
      site: string,
      date: string,
      status: 'late' | 'absent' | 'missing_out' | 'ok',
      extra: object = {},
    ) =>
      db.attendanceDay.create({
        data: {
          employeeId: id(emp),
          siteId: id(site),
          shiftTemplateId: shift.id,
          workDate: d(date),
          status,
          computedAt: NOW,
          lockedAt: NOW,
          ...extra,
        },
      });
    await day('e1', 's1', '2026-12-10', 'late', { lateMinutes: 20, earlyMinutes: 10 });
    await day('e2', 's1', '2026-12-10', 'absent');
    await day('e3', 's3', '2026-12-10', 'missing_out');
    await day('e5', 's1', '2026-12-10', 'ok');

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('staffing: shortage/surplus per site and shift, scoped, future dates by roster', async () => {
    const r = await get('hrhead', '/reports/staffing?date=2026-12-10');
    expect(r.status).toBe(200);
    const p1 = r.body.rows.find((x: { siteId: string }) => x.siteId === id('s1'));
    expect(p1).toMatchObject({
      siteName: 'Mục tiêu s1',
      customerName: 'Ngân hàng ACB',
      required: 2,
      rostered: 3,
      checkedIn: 1,
      shortage: 0,
      surplus: 1,
      shift: { id: id('shift'), name: 'Ngày 12h' },
      posts: [{ name: 'Cổng chính', required: 2 }],
      hasRequirement: true,
    });
    expect(r.body.rows.find((x: { siteId: string }) => x.siteId === id('s3'))).toMatchObject({
      required: 1,
      rostered: 1,
      shortage: 0,
      surplus: 0,
    });
    // hr1 chỉ thấy chi nhánh 1
    const own = await get('hr1', '/reports/staffing?date=2026-12-10');
    expect(own.body.rows.map((x: { siteId: string }) => x.siteId)).toEqual([id('s1')]);
    // ngày tương lai chưa xếp ca: thiếu đủ định biên
    const fut = await get('hr1', '/reports/staffing?date=2026-12-20');
    expect(fut.body.rows).toEqual([
      expect.objectContaining({ required: 2, rostered: 0, shortage: 2, surplus: 0 }),
    ]);
    expect(
      (await get('hrhead', `/reports/staffing?date=2026-12-10&customerId=${id('vcb')}`)).body.rows,
    ).toEqual([]);
    expect((await get('hr1', `/reports/staffing?date=2026-12-10&siteId=${id('s3')}`)).status).toBe(404);
    expect((await get('sc4', '/reports/staffing?date=2026-12-10')).status).toBe(403);
    expect((await get('hr1', '/reports/staffing?date=10-12-2026')).status).toBe(400);
  });

  it('reinforcements: dispatches into sites for a period, grouped per site', async () => {
    const r = await get('hr1', '/reports/reinforcements?from=2026-12-10&to=2026-12-11');
    expect(r.status).toBe(200);
    expect(r.body.byToSite).toEqual([{ siteId: id('s1'), siteName: 'Mục tiêu s1', people: 2, orders: 2 }]);
    expect(r.body.items.map((x: { status: string }) => x.status).sort()).toEqual(['active', 'draft']);
    expect(r.body.items[0]).toMatchObject({ toSiteName: 'Mục tiêu s1', fromSiteName: 'Mục tiêu s3' });
    const wide = await get('hr1', '/reports/reinforcements?from=2026-12-10&to=2026-12-13');
    expect(wide.body.byToSite[0].people).toBe(3);
    // danh sách điều động có lọc kỳ và mục tiêu
    const list = await get(
      'hr1',
      `/dispatches?from=2026-12-10&to=2026-12-11&siteId=${id('s1')}&pageSize=100`,
    );
    expect(list.status).toBe(200);
    expect(list.body.items.map((x: { status: string }) => x.status).sort()).toEqual([
      'active',
      'cancelled',
      'draft',
    ]);
    const one = await get('hr1', '/dispatches?from=2026-12-12&to=2026-12-12');
    expect(one.body.items.map((x: { fromAt: string }) => x.fromAt)).toContain('2026-12-12T00:00:00.000Z');
    expect(one.body.items.map((x: { fromAt: string }) => x.fromAt)).not.toContain('2026-12-10T00:00:00.000Z');
    expect((await get('hr1', `/dispatches?siteId=${id('s2')}`)).body.items).toHaveLength(0);
  });

  it('workforce changes: hires, leavers by reason, transfers; scoped', async () => {
    const r = await get('hr1', '/reports/workforce-changes?from=2026-12-01&to=2026-12-31');
    expect(r.status).toBe(200);
    expect(r.body.summary).toMatchObject({
      hired: 1,
      left: 1,
      transferred: 1,
      byReason: { resigned: 1, abandoned: 0, terminated: 0, contract_end: 0 },
    });
    const byType = (t: string) => r.body.items.filter((x: { type: string }) => x.type === t);
    expect(byType('hire')[0]).toMatchObject({ employeeId: id('e2'), date: '2026-12-08' });
    expect(byType('leave')[0]).toMatchObject({
      employeeId: id('e2'),
      date: '2026-12-05',
      reason: 'resigned',
    });
    expect(byType('transfer')[0]).toMatchObject({
      employeeId: id('e1'),
      fromUnit: 'Mục tiêu s1',
      toUnit: 'Mục tiêu s2',
      date: '2026-12-09',
    });
    expect(JSON.stringify(r.body)).not.toMatch(/001090/); // không lộ CCCD
    const all = await get('admin', '/reports/workforce-changes?from=2026-12-01&to=2026-12-31');
    expect(all.body.summary.hired).toBe(2); // thêm e4 ở chi nhánh 3
    expect(
      (await get('admin', `/reports/workforce-changes?from=2026-12-01&to=2026-12-31&orgUnitId=${id('cn3')}`))
        .body.summary.hired,
    ).toBe(1);
  });

  it('secondary alert scan opens each kind once and violations report merges days + alerts', async () => {
    await ev('e1', 's1', 'in', hoursAgo(2), { flags: ['out_of_geofence'] });
    await ev('e2', 's1', 'in', hoursAgo(4));
    await ev('e2', 's3', 'in', hoursAgo(3)); // vào hai mục tiêu trong 12 giờ
    for (const e of ['e1', 'e2', 'e5'])
      await ev(e, 's1', 'in', hoursAgo(1), { method: 'manual', actor: 'u_off1' });
    for (const date of ['2026-12-08', '2026-12-09', '2026-12-10'])
      await fx.db.attendanceDay.create({
        data: {
          employeeId: id('e4'),
          siteId: id('s4'),
          shiftTemplateId: id('shift'),
          workDate: d(date),
          status: 'absent',
          computedAt: NOW,
          lockedAt: NOW,
        },
      });
    const cfgScan = { manualHeavyPerDay: 3, abandonDays: 3 };
    const first = await scanSecondaryAlerts(fx.db, NOW, cfgScan);
    expect(first).toEqual({
      out_of_geofence: 1,
      double_checkin: 1,
      officer_manual_heavy: 1,
      abandon_suspect: 1,
    });
    expect(await scanSecondaryAlerts(fx.db, NOW, cfgScan)).toEqual({
      out_of_geofence: 0,
      double_checkin: 0,
      officer_manual_heavy: 0,
      abandon_suspect: 0,
    });
    // cán bộ cấp 1 nhận thông báo cảnh báo ngoài vùng
    expect(await fx.db.notification.count({ where: { userId: id('u_off1') } })).toBeGreaterThan(0);

    const v = await get('hrhead', '/reports/violations?from=2026-12-01&to=2026-12-31');
    expect(v.status).toBe(200);
    expect(v.body.summary).toMatchObject({
      late: 1,
      early: 1,
      absent: 1,
      missing_out: 1,
      missing_in: 0,
      out_of_geofence: 1,
      double_checkin: 1,
      officer_manual_heavy: 1,
      abandon_suspect: 0, // e4 ở chi nhánh 3, ngoài phạm vi
    });
    const late = v.body.items.find((x: { kind: string }) => x.kind === 'late');
    expect(late).toMatchObject({
      employeeId: id('e1'),
      minutes: 20,
      siteName: 'Mục tiêu s1',
      workDate: '2026-12-10',
    });
    const heavy = v.body.items.find((x: { kind: string }) => x.kind === 'officer_manual_heavy');
    expect(typeof heavy.fullName).toBe('string'); // tên người chấm (tài khoản)
    expect(heavy.detail).toContain('3 lượt');
    const admin = await get('admin', '/reports/violations?from=2026-12-01&to=2026-12-31');
    expect(admin.body.summary.abandon_suspect).toBe(1);
    const only = await get('hrhead', '/reports/violations?from=2026-12-01&to=2026-12-31&kind=absent');
    expect(only.body.items.map((x: { kind: string }) => x.kind)).toEqual(['absent']);
    expect(
      (await get('hr1', `/reports/violations?from=2026-12-01&to=2026-12-31&siteId=${id('s3')}`)).status,
    ).toBe(404);
    expect((await get('hr1', '/reports/violations?from=2026-01-01&to=2026-12-31')).status).toBe(400);
    expect((await get('sc4', '/reports/violations?from=2026-12-01&to=2026-12-31')).status).toBe(403);
  });
});
