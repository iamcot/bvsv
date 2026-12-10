import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
  t = new Date('2026-12-10T00:10:00Z');
  override now() {
    return this.t;
  }
}
const WD = '2026-12-10';
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

describe.skipIf(!hasDb)('ad-hoc dispatch (real DB)', () => {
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
  const dispatch = (u: string, emp: string, site: string, extra: object = {}) =>
    post(u, '/dispatches', {
      employeeId: id(emp),
      toSiteId: id(site),
      workDate: WD,
      shiftTemplateId: id('shift'),
      reason: 'thiếu người ca sáng',
      ...extra,
    });
  let n = 0;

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
    await db.dispatch.deleteMany({});
    await db.userSite.create({
      data: { userId: id('u_off1'), siteId: id('s2'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    for (const [emp, site] of [
      ['e3', 's3'],
      ['e4', 's4'],
      ['e1', 's1'],
    ] as const) {
      await db.rosterEntry.create({
        data: {
          employeeId: id(emp),
          siteId: id(site),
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

  it('validates input and refuses targets outside the requester scope', async () => {
    await dispatch('hr1', 'e2', 's1', { reason: 'x' }).then((r) => expect(r.status).toBe(400));
    await dispatch('hr1', 'e2', 's3').then((r) => expect(r.status).toBe(403));
    await dispatch('hr1', 'e2', 's1', { workDate: '2026-12-01' }).then((r) => expect(r.status).toBe(400));
    await dispatch('sc4', 'e2', 's4').then((r) => expect(r.status).toBe(403)); // thiếu dispatch.write
  });

  it('own-scope person: takes effect immediately and creates the roster entry', async () => {
    const r = await dispatch('hr1', 'e2', 's2');
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('active');
    expect(r.body.pendingConfirmation).toBe(false);
    const entry = await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r.body.rosterEntryId } });
    expect(entry).toMatchObject({ siteId: id('s2'), source: 'dispatch', status: 'planned' });
    await dispatch('hr1', 'e2', 's1').then((x) => expect(x.status).toBe(409)); // trùng thời gian
    const roster = await get('off1', `/roster?from=${WD}&to=${WD}&siteId=${id('s2')}`);
    expect(roster.body.map((x: { source: string }) => x.source)).toEqual(['dispatch']);
  });

  it('person of another manager: draft, punchable on the spot, confirmed only by the owning side', async () => {
    const r = await dispatch('off1', 'e3', 's1');
    expect(r.status).toBe(201);
    expect(r.body.status).toBe('draft');
    expect(r.body.pendingConfirmation).toBe(true);
    expect(r.body.fromSiteId).toBe(id('s3'));
    expect(r.body.employee.fullName).toBe('Lê Văn Cường');
    expect((await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r.body.rosterEntryId } })).siteId).toBe(
      id('s1'),
    );

    // chấm ngay tại mục tiêu nhận dù người này ngoài danh sách của cán bộ
    const e3 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e3') } });
    const photo = (
      await request(app.getHttpServer())
        .post('/uploads/attendance-photo')
        .set(await auth('off1'))
        .set('Content-Type', 'image/jpeg')
        .send(JPEG)
    ).body.photoKey;
    const punch = await post('off1', '/attendance/events', {
      idempotencyKey: `adhoc-key-${++n}-xxxxxxx`,
      method: 'qr',
      kind: 'in',
      siteId: id('s1'),
      qrToken: e3.qrToken,
      photoKey: photo,
      lat: 10.78,
      lng: 106.7,
    });
    expect(punch.status).toBe(201);

    // bên quản lý người đó thấy lệnh chờ xác nhận; bên tạo và bên không liên quan thì không xác nhận được
    const toConfirm = await get('hrhead', '/dispatches?view=to_confirm');
    expect(toConfirm.body.items.map((d: { id: string }) => d.id)).toContain(r.body.id);
    await post('off1', `/dispatches/${r.body.id}/confirm`).then((x) => expect(x.status).toBe(403));
    await post('hr1', `/dispatches/${r.body.id}/confirm`).then((x) => expect(x.status).toBe(403));
    const ok = await post('hrhead', `/dispatches/${r.body.id}/confirm`);
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('active');
    await post('hrhead', `/dispatches/${r.body.id}/confirm`).then((x) => expect(x.status).toBe(409));
    // từ lúc xác nhận, người này hiện trong phạm vi của cán bộ nhận
    const incoming = await get('off1', '/dispatches?view=incoming&status=active');
    expect(incoming.body.items.map((d: { id: string }) => d.id)).toContain(r.body.id);
    // đã có lượt chấm thì không hủy kiểu điều động được
    await post('off1', `/dispatches/${r.body.id}/cancel`).then((x) =>
      expect([x.status, x.body.code]).toEqual([409, 'has_punches']),
    );
  });

  it('cancelling a draft before any punch restores the original schedule', async () => {
    const r = await dispatch('off1', 'e4', 's1');
    expect(r.body.status).toBe('draft');
    expect((await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r.body.rosterEntryId } })).siteId).toBe(
      id('s1'),
    );
    await post('admin', `/dispatches/${r.body.id}/cancel`).then((x) => expect(x.status).toBe(200)); // bên quản lý người đó từ chối
    const back = await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r.body.rosterEntryId } });
    expect(back).toMatchObject({ siteId: id('s4'), source: 'plan', status: 'planned' });
    expect((await fx.db.dispatch.findUniqueOrThrow({ where: { id: r.body.id } })).status).toBe('cancelled');
    await post('admin', `/dispatches/${r.body.id}/cancel`).then((x) =>
      expect(x.body.status).toBe('cancelled'),
    ); // idempotent
  });

  it('draft dispatches are invisible to unrelated users', async () => {
    const r = await dispatch('off1', 'e4', 's2');
    expect(r.body.status).toBe('draft');
    const unrelated = await get('hr1', '/dispatches?view=to_confirm');
    expect(unrelated.body.items.map((d: { id: string }) => d.id)).not.toContain(r.body.id);
  });
});
