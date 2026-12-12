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
    // thông báo hai chiều: lệnh chờ báo bên quản lý người đó, xác nhận xong báo lại người tạo lệnh
    const events = async (user: string, ev: string) =>
      (await fx.db.notification.findMany({ where: { userId: id(user) } })).filter((n) => {
        const p = n.payload as { kind?: string; event?: string; refId?: string };
        return p.kind === 'event' && p.event === ev && p.refId === r.body.id;
      });
    expect(await events('u_hrhead', 'dispatch_pending')).toHaveLength(1);
    expect(await events('u_off1', 'dispatch_confirmed')).toHaveLength(1);
    expect(await events('u_off1', 'dispatch_pending')).toHaveLength(0); // người tạo không tự nhận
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
    const told = (await fx.db.notification.findMany({ where: { userId: id('u_off1') } })).filter(
      (n) => (n.payload as { event?: string; refId?: string }).event === 'dispatch_cancelled',
    );
    expect(told.some((n) => (n.payload as { refId?: string }).refId === r.body.id)).toBe(true);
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

  it('dispatch letter: online view, PDF, replaced person, masked for users without sensitive access', async () => {
    await fx.db.person.updateMany({
      where: { employees: { some: { id: id('e1') } } },
      data: { education: '12/12', phone: '0900000000' },
    });
    await fx.db.rosterEntry.deleteMany({ where: { employeeId: id('e1') } });
    const r = await dispatch('hr1', 'e1', 's2', { replacesEmployeeId: id('e2') });
    expect(r.status).toBe(201);
    expect(r.body.replacesEmployeeId).toBe(id('e2'));
    await dispatch('hr1', 'e5', 's2', { replacesEmployeeId: id('e5') }).then((x) =>
      expect(x.status).toBe(400),
    );

    const full = await get('hr1', `/dispatches/${r.body.id}/letter`);
    expect(full.status).toBe(200);
    expect(full.body.full).toBe(true);
    expect(full.body.letter.employee).toMatchObject({ cccd: '001090000001', education: '12/12' });
    expect(full.body.letter.replaces).toBe('Trần Thị Bình');
    expect(full.body.model.dateLine).toMatch(/ngày 10 tháng 12 năm 2026$/);
    expect(full.body.filename).toBe('LDD.NV Nguyễn Văn An_Mục tiêu s2_Ngày 10.12.2026.pdf');
    expect(full.body.photoKey).toBeUndefined();
    expect(
      await fx.db.accessLog.count({ where: { entity: 'dispatch', entityId: r.body.id, field: 'letter' } }),
    ).toBe(1);

    const masked = await get('off1', `/dispatches/${r.body.id}/letter`);
    expect(masked.status).toBe(200);
    expect(masked.body.full).toBe(false);
    expect(masked.body.letter.employee.cccd).toBe('••••••••0001');
    await get('sc4', `/dispatches/${r.body.id}/letter`).then((x) => expect(x.status).toBe(403));
    await get('hrhead', `/dispatches/${r.body.id}/letter`).then((x) => expect(x.status).toBe(200));

    const pdf = await request(app.getHttpServer())
      .get(`/dispatches/${r.body.id}/letter.pdf`)
      .set(await auth('hr1'))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');

    // đổi/bỏ người được thay
    const patched = await request(app.getHttpServer())
      .patch(`/dispatches/${r.body.id}`)
      .set(await auth('hr1'))
      .send({ replacesEmployeeId: null });
    expect([patched.status, patched.body.replacesEmployeeId]).toEqual([200, null]);

    // ảnh nhân sự: tải lên ở hồ sơ, lệnh đọc lại được
    await get('hr1', `/dispatches/${r.body.id}/photo`).then((x) => expect(x.status).toBe(404));
    const up = await request(app.getHttpServer())
      .post(`/employees/${id('e1')}/photo`)
      .set(await auth('hr1'))
      .set('Content-Type', 'image/jpeg')
      .send(JPEG);
    expect(up.status).toBe(201);
    await get('hr1', `/dispatches/${r.body.id}/photo`).then((x) => expect(x.status).toBe(200));
    await get('hr1', `/employees/${id('e1')}`).then((x) => expect(x.body.hasPhoto).toBe(true));

    // lệnh đã hủy không xuất PDF
    await post('hr1', `/dispatches/${r.body.id}/cancel`).then((x) => expect(x.status).toBe(200));
    await get('hr1', `/dispatches/${r.body.id}/letter.pdf`).then((x) => expect(x.status).toBe(409));
  });

  it('letter settings: only rules.write can change them', async () => {
    const cur = await get('hr1', '/dispatches/letter-settings');
    expect(cur.body.place).toBe('TP. Hồ Chí Minh');
    const body = { ...cur.body, place: 'Hà Nội' };
    delete body.logoKey;
    const put = (u: string) =>
      auth(u).then((h) => request(app.getHttpServer()).put('/dispatches/letter-settings').set(h).send(body));
    await put('hr1').then((x) => expect(x.status).toBe(403));
    await put('admin').then((x) => expect([x.status, x.body.place]).toEqual([200, 'Hà Nội']));
    const logo = await request(app.getHttpServer())
      .post('/dispatches/letter-settings/logo')
      .set(await auth('admin'))
      .set('Content-Type', 'image/jpeg')
      .send(JPEG);
    expect(logo.status).toBe(201);
    expect(logo.body.logoKey).toMatch(/^branding\//);
    await get('hr1', '/dispatches/letter-settings/logo').then((x) => expect(x.status).toBe(200));
  });

  it('candidates: free first, then within radius, same branch, same region', async () => {
    await fx.db.site.update({ where: { id: id('s2') }, data: { lat: 10.79, lng: 106.7 } });
    await fx.db.site.update({ where: { id: id('s3') }, data: { lat: 21.03, lng: 105.85 } });
    await fx.db.assignment.create({
      data: { employeeId: id('e2'), siteId: id('s2'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    const url = `/dispatches/candidates?toSiteId=${id('s1')}&workDate=${WD}&onlyFree=false`;
    await get('sc4', url).then((x) => expect(x.status).toBe(403));
    const r = await get('admin', url);
    expect(r.status).toBe(200);
    expect(r.body.radiusKm).toBe(30);
    type Row = { id: string; distanceKm: number | null; tier: number; state: string };
    const rows = r.body.items as Row[];
    const by = (k: string) => rows.find((x) => x.id === id(k))!;
    expect(by('e2').distanceKm).toBeLessThan(2);
    expect(by('e2').tier).toBe(0);
    expect(by('e3').distanceKm).toBeGreaterThan(1000);
    expect(by('e3').tier).toBeGreaterThan(0);
    const order = ['free', 'busy', 'dispatched'];
    const states = rows.map((x) => order.indexOf(x.state));
    expect(states).toEqual([...states].sort((a, b) => a - b));
    const free = await get('admin', `/dispatches/candidates?toSiteId=${id('s1')}&workDate=${WD}&radiusKm=1`);
    expect(free.body.radiusKm).toBe(1);
    expect((free.body.items as Row[]).every((x) => x.state === 'free')).toBe(true);
  });

  it('dispatches to a shift with a staff request attach to it, block over-dispatch, fill post gaps; cancel frees the slot', async () => {
    const WD2 = '2026-12-11';
    const day = new Date(`${WD2}T00:00:00Z`);
    const req = await fx.db.alert.create({
      data: {
        kind: 'staff_request',
        siteId: id('s2'),
        workDate: day,
        shiftTemplateId: id('shift'),
        expected: 2,
        level: 1,
        status: 'open',
        openedAt: clock.t,
      },
    });
    const postA = await fx.db.post.create({ data: { siteId: id('s2'), name: 'Cổng A', sort: 1 } });
    const gap = await fx.db.alert.create({
      data: {
        kind: 'post_gap',
        siteId: id('s2'),
        postId: postA.id,
        workDate: day,
        shiftTemplateId: id('shift'),
        expected: 1,
        actual: 0,
        level: 1,
        status: 'open',
        openedAt: clock.t,
      },
    });
    const d1 = await dispatch('admin', 'e1', 's2', { workDate: WD2 });
    expect(d1.status).toBe(201);
    let a = await fx.db.alert.findUniqueOrThrow({ where: { id: req.id } });
    expect(a).toMatchObject({ status: 'acknowledged', resolution: { dispatchIds: [d1.body.id] } });
    // Thủng vị trí được bù bằng lệnh này: đã xử lý, người được điều gán luôn vào vị trí thiếu.
    expect(await fx.db.alert.findUniqueOrThrow({ where: { id: gap.id } })).toMatchObject({
      status: 'resolved',
    });
    expect((await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: d1.body.rosterEntryId } })).postId).toBe(
      postA.id,
    );
    const d2 = await dispatch('admin', 'e3', 's2', { workDate: WD2 });
    expect(d2.status).toBe(201);
    a = await fx.db.alert.findUniqueOrThrow({ where: { id: req.id } });
    expect(a.status).toBe('resolved');
    // Gắn lại qua cảnh báo (luồng từ trang Cảnh báo) không báo lỗi.
    expect((await post('admin', `/alerts/${req.id}/reassign`, { dispatchId: d2.body.id })).status).toBe(200);
    const d3 = await dispatch('admin', 'e5', 's2', { workDate: WD2 });
    expect([d3.status, d3.body.code]).toEqual([409, 'over_requested']);
    expect(await fx.db.dispatch.count({ where: { employeeId: id('e5'), toSiteId: id('s2') } })).toBe(0);
    // Hủy một lệnh: yêu cầu mở lại (đang xử lý), còn chỗ cho người khác.
    expect((await post('admin', `/dispatches/${d2.body.id}/cancel`)).status).toBe(200);
    a = await fx.db.alert.findUniqueOrThrow({ where: { id: req.id } });
    expect(a).toMatchObject({ status: 'acknowledged', resolution: { dispatchIds: [d1.body.id] } });
    expect((await dispatch('admin', 'e5', 's2', { workDate: WD2 })).status).toBe(201);
  });
});
