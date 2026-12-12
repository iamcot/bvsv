import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanPostGaps } from '@bvsv/core';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { Clock } from '../common/clock.js';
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
class TestClock extends Clock {
  t = new Date('2026-12-10T00:10:00Z'); // 07:10 giờ VN
  override now() {
    return this.t;
  }
}
const WD = '2026-12-10';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);
const at = (hhmmUtc: string) => new Date(`${WD}T${hhmmUtc}:00Z`);

describe.skipIf(!hasDb)('alerts: post gaps, escalation, handling (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const clock = new TestClock();
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const auth = async (u: string) => {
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
    return { Authorization: `Bearer ${tokens.get(u)}` };
  };
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  let n = 0;
  const punchIn = async (u: string, emp: string) => {
    const e = await fx.db.employee.findUniqueOrThrow({ where: { id: id(emp) } });
    const photo = (
      await request(app.getHttpServer())
        .post('/uploads/attendance-photo')
        .set(await auth(u))
        .set('Content-Type', 'image/jpeg')
        .send(JPEG)
    ).body.photoKey;
    return post(u, '/attendance/events', {
      idempotencyKey: `alert-key-${++n}-xxxxxxxx`,
      method: 'qr',
      kind: 'in',
      siteId: id('s1'),
      qrToken: e.qrToken,
      photoKey: photo,
      lat: 10.78,
      lng: 106.7,
    });
  };
  const notified = (userKey: string) =>
    fx.db.notification.count({ where: { userId: id(`u_${userKey}`), channel: 'in_app' } });

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'bvsv-photos-'));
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
    await db.site.update({ where: { id: id('s1') }, data: { lat: 10.78, lng: 106.7, radiusM: 150 } });
    const p1 = await db.post.create({ data: { siteId: id('s1'), name: 'Cổng chính' } });
    const p2 = await db.post.create({ data: { siteId: id('s1'), name: 'Kho' } });
    fx.ids.p1 = p1.id;
    fx.ids.p2 = p2.id;
    await db.assignment.create({
      data: { employeeId: id('e2'), siteId: id('s1'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    const from = new Date('2026-01-01T00:00:00Z');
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
          postId: p2.id,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: 1,
          fromDate: from,
        },
      ],
    });
    for (const emp of ['e1', 'e2']) {
      await db.rosterEntry.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          postId: p1.id,
          shiftTemplateId: shift.id,
          workDate: new Date(`${WD}T00:00:00Z`),
        },
      });
    }
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(clock)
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

  it('does not alert before check-in window closes + 1 minute', async () => {
    clock.t = at('01:00'); // 08:00 VN: hết hạn vào ca nhưng chưa quá 1 phút
    expect(await scanPostGaps(fx.db, clock.t)).toEqual({ opened: 0, updated: 0, resolved: 0 });
  });

  it('opens one alert per unfilled post, idempotent, notifies the site officer (level 1)', async () => {
    clock.t = at('00:10');
    expect((await punchIn('off1', 'e1')).status).toBe(201); // p1 có 1/2
    clock.t = at('01:05');
    const first = await scanPostGaps(fx.db, clock.t);
    expect(first.opened).toBe(2); // p1 thiếu 1, p2 thiếu 1
    expect(await scanPostGaps(fx.db, clock.t)).toMatchObject({ opened: 0, updated: 2 });
    const list = await get('off1', '/alerts?active=true');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);
    const a1 = list.body.items.find((x: { postId: string }) => x.postId === id('p1'));
    expect(a1).toMatchObject({
      kind: 'post_gap',
      expected: 2,
      actual: 1,
      missing: 1,
      level: 1,
      status: 'open',
    });
    expect(await notified('off1')).toBe(2);
    expect(await notified('hr1')).toBe(0);
  });

  it('escalates unacknowledged alerts to level 2 after 15 min and level 3 after 30 min', async () => {
    const { escalateAlerts } = await import('@bvsv/core');
    clock.t = at('01:14');
    expect(await escalateAlerts(fx.db, clock.t)).toBe(0);
    clock.t = at('01:21');
    expect(await escalateAlerts(fx.db, clock.t)).toBe(2);
    expect(await notified('hr1')).toBe(2);
    expect(await escalateAlerts(fx.db, clock.t)).toBe(0); // không báo lặp
    clock.t = at('01:36');
    expect(await escalateAlerts(fx.db, clock.t)).toBe(2);
    expect(await notified('hrhead')).toBe(2);
    const a = (await get('hrhead', '/alerts?active=true&kind=post_gap')).body.items[0];
    expect(a.level).toBe(3);
    expect(a.gapMinutes).toBeGreaterThan(0);
  });

  it('keeps scope: other branch officers do not see them; notifications are per user', async () => {
    const r = await get('sc4', '/alerts?active=true');
    expect(r.status === 403 || (r.status === 200 && r.body.total === 0)).toBe(true);
    const one = (await get('off1', '/alerts?active=true')).body.items[0];
    expect([403, 404]).toContain((await get('sc4', `/alerts/${one.id}`)).status);
    const mine = await get('off1', '/notifications?unread=true');
    expect(mine.body.length).toBeGreaterThan(0);
    expect((await post('off1', `/notifications/${mine.body[0].id}/read`)).body.updated).toBe(1);
    expect((await post('hr1', `/notifications/${mine.body[0].id}/read`)).body.updated).toBe(0);
  });

  it('auto-resolves when the post is filled again (e.g. an approved explanation)', async () => {
    clock.t = at('01:40');
    // Quá khung giờ chấm thì không chấm trực tiếp được; người bù vào qua đơn giải trình đã duyệt (sự kiện adjust_in).
    expect((await punchIn('off1', 'e2')).body.code).toBe('out_of_window');
    const entry = await fx.db.rosterEntry.findFirstOrThrow({ where: { employeeId: id('e2') } });
    await fx.db.attendanceEvent.create({
      data: {
        employeeId: id('e2'),
        siteId: id('s1'),
        postId: id('p1'),
        rosterEntryId: entry.id,
        kind: 'adjust_in',
        method: 'manual',
        serverAt: clock.t,
        actorUserId: id('u_hr1'),
        note: 'đơn giải trình đã duyệt',
        idempotencyKey: 'alert-adjust-in-key-0001',
      },
    });
    const r = await scanPostGaps(fx.db, clock.t);
    expect(r.resolved).toBe(1);
    const a = await fx.db.alert.findFirstOrThrow({ where: { postId: id('p1') } });
    expect(a).toMatchObject({ status: 'resolved', actual: 2 });
    expect(a.resolution).toMatchObject({ auto: true });
  });

  it('acknowledge stops escalation; reassign links a dispatch; close needs a reason', async () => {
    const p2 = (await fx.db.alert.findFirstOrThrow({ where: { postId: id('p2') } })).id;
    // đã ở cấp 3 → nhận
    expect((await post('off1', `/alerts/${p2}/ack`)).status).toBe(200);
    expect((await post('off1', `/alerts/${p2}/ack`)).status).toBe(409);
    expect((await post('sc4', `/alerts/${p2}/ack`)).status).toBeGreaterThanOrEqual(403);

    const d = await post('off1', '/dispatches', {
      employeeId: id('e3'),
      toSiteId: id('s1'),
      workDate: WD,
      shiftTemplateId: id('shift'),
      postId: id('p2'),
      reason: 'bù thiếu người kho',
    });
    expect(d.status).toBe(201);
    // Lệnh điều động tới đúng vị trí/ca đang thủng tự gắn vào cảnh báo và chuyển "đã xử lý".
    expect(await fx.db.alert.findUniqueOrThrow({ where: { id: p2 } })).toMatchObject({
      status: 'resolved',
      resolution: { dispatchIds: [d.body.id] },
    });
    await fx.db.alert.update({ where: { id: p2 }, data: { status: 'acknowledged', resolution: {} } });
    expect((await post('off1', `/alerts/${p2}/reassign`, { dispatchId: id('shift') })).status).toBe(404);
    const done = await post('off1', `/alerts/${p2}/reassign`, { dispatchId: d.body.id });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({
      status: 'resolved',
      resolution: { action: 'reassign', dispatchId: d.body.id },
    });
    expect((await post('off1', `/alerts/${p2}/close`, { reason: 'x' })).status).toBe(409);

    // cảnh báo mới thiếu người: đóng thủ công phải có lý do
    await fx.db.alert.update({
      where: { id: p2 },
      data: { status: 'open', resolution: undefined, resolvedAt: null },
    });
    expect((await post('off1', `/alerts/${p2}/close`, {})).status).toBe(400);
    const closed = await post('off1', `/alerts/${p2}/close`, {
      reason: 'Khách cho phép thiếu',
      dismiss: true,
    });
    expect(closed.body).toMatchObject({
      status: 'dismissed',
      resolution: { reason: 'Khách cho phép thiếu' },
    });
    // đã bỏ qua thủ công ⇒ quét lại không mở lại
    clock.t = at('01:50');
    await scanPostGaps(fx.db, clock.t);
    expect((await fx.db.alert.findUniqueOrThrow({ where: { id: p2 } })).status).toBe('dismissed');
    expect(
      await fx.db.auditLog.count({
        where: { action: { in: ['alert.ack', 'alert.reassign', 'alert.dismiss'] } },
      }),
    ).toBe(3);
  });

  it('site commanders can ask for replacement staff (staff_request), once per shift, only in scope', async () => {
    clock.t = at('02:00');
    const body = {
      siteId: id('s4'),
      workDate: WD,
      shiftTemplateId: id('shift'),
      headcount: 2,
      reason: 'Ốm 2 người',
    };
    const r = await post('sc4', '/alerts/staff-requests', body);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ kind: 'staff_request', expected: 2, note: 'Ốm 2 người', status: 'open' });
    expect((await post('sc4', '/alerts/staff-requests', body)).body.code).toBe('already_requested');
    expect((await post('sc4', '/alerts/staff-requests', { ...body, siteId: id('s1') })).status).toBe(404);
    expect((await post('sc4', '/alerts/staff-requests', { ...body, reason: '' })).status).toBe(400);
    const mine = await get('sc4', `/alerts?siteId=${id('s4')}&kind=staff_request`);
    expect(mine.body.items).toHaveLength(1);
    expect((await post('sc4', `/alerts/${r.body.id}/ack`)).status).toBe(403); // xử lý là việc của cán bộ/hành chính
    expect(await fx.db.auditLog.count({ where: { action: 'alert.staff_request' } })).toBe(1);
  });

  it('a staff request takes at most the requested number of dispatches, then closes', async () => {
    const req = await fx.db.alert.findFirstOrThrow({ where: { kind: 'staff_request' } });
    await fx.db.alert.update({
      where: { id: req.id },
      data: { siteId: id('s1'), expected: 1, status: 'acknowledged' },
    });
    const ds = await fx.db.dispatch.findMany({ where: { toSiteId: id('s1') }, take: 2 });
    const mk = async () =>
      fx.db.dispatch.create({
        data: {
          employeeId: id('e3'),
          toSiteId: id('s1'),
          fromAt: clock.t,
          toAt: new Date(clock.t.getTime() + 3600_000),
          status: 'active',
          requestedBy: id('u_off1'),
        },
      });
    const d1 = ds[0] ?? (await mk());
    // Lệnh chỉ gắn được vào cảnh báo cùng ngày và ca.
    const re1 = d1.rosterEntryId
      ? await fx.db.rosterEntry.findUnique({ where: { id: d1.rosterEntryId } })
      : null;
    if (re1)
      await fx.db.alert.update({
        where: { id: req.id },
        data: { workDate: re1.workDate, shiftTemplateId: re1.shiftTemplateId },
      });
    const d2 = await mk();
    const r1 = await post('off1', `/alerts/${req.id}/reassign`, { dispatchId: d1.id });
    expect(r1.body).toMatchObject({ status: 'resolved', resolution: { dispatchIds: [d1.id] } });
    const r2 = await post('off1', `/alerts/${req.id}/reassign`, { dispatchId: d2.id });
    expect([r2.status, r2.body.code]).toEqual([409, 'over_requested']);
  });
});
