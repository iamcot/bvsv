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
  accessTtlSec: 3600 * 24,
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
  at(iso: string) {
    this.t = new Date(iso);
  }
}
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
const WD = '2026-12-10'; // Thứ Năm
const GEO = { lat: 10.78, lng: 106.7, gpsAccuracyM: 10 };

describe.skipIf(!hasDb)('attendance events API (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const clock = new TestClock();
  const tokens = new Map<string, string>();
  let n = 0;
  const key = () => `key-${Date.now()}-${++n}-xxxxxxxx`;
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
  const post = async (u: string, url: string, body: object) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const upload = async (u: string) =>
    (
      await request(app.getHttpServer())
        .post('/uploads/attendance-photo')
        .set(await auth(u))
        .set('Content-Type', 'image/jpeg')
        .send(JPEG)
        .expect(201)
    ).body.photoKey as string;
  const qrIn = async (u: string, emp: string, kind: 'in' | 'out', extra: object = {}) => {
    const e = await fx.db.employee.findUniqueOrThrow({ where: { id: id(emp) } });
    return post(u, '/attendance/events', {
      idempotencyKey: key(),
      method: 'qr',
      kind,
      siteId: id('s1'),
      qrToken: e.qrToken,
      photoKey: await upload(u),
      ...GEO,
      ...extra,
    });
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'bvsv-photos-'));
    process.env.MANUAL_PUNCH_MONTHLY_CAP = '2';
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
    await db.dispatch.updateMany({
      data: { fromAt: new Date('2026-12-09T00:00:00Z'), toAt: new Date('2026-12-13T00:00:00Z') },
    });
    await db.site.update({ where: { id: id('s1') }, data: { lat: 10.78, lng: 106.7, radiusM: 150 } });
    await db.site.update({ where: { id: id('s2') }, data: { isSingleGuard: true } });
    const p1 = await db.post.create({ data: { siteId: id('s1'), name: 'Cổng chính', sort: 1 } });
    const p2 = await db.post.create({ data: { siteId: id('s1'), name: 'Kho', sort: 2 } });
    fx.ids.p1 = p1.id;
    await db.postRequirement.create({
      data: {
        postId: p1.id,
        shiftTemplateId: shift.id,
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        headcount: 2,
        fromDate: new Date('2026-01-01T00:00:00Z'),
      },
    });
    await db.postRequirement.create({
      data: {
        postId: p2.id,
        shiftTemplateId: shift.id,
        weekdays: [1],
        headcount: 1,
        fromDate: new Date('2026-01-01T00:00:00Z'),
      },
    });
    await db.userSite.create({
      data: { userId: id('u_off1'), siteId: id('s2'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    await db.assignment.create({
      data: { employeeId: id('e2'), siteId: id('s2'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    const entry = async (emp: string, site: string, post?: string) =>
      (fx.ids[`r_${emp}`] = (
        await db.rosterEntry.create({
          data: {
            employeeId: id(emp),
            siteId: id(site),
            postId: post,
            shiftTemplateId: shift.id,
            workDate: new Date(`${WD}T00:00:00Z`),
          },
        })
      ).id);
    await entry('e1', 's1', p1.id);
    await entry('e5', 's1', p1.id); // người điều động tới s1
    await entry('e2', 's2');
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

  it('uploads only real images and keeps them private to the uploader', async () => {
    const http = request(app.getHttpServer());
    await http
      .post('/uploads/attendance-photo')
      .set(await auth('off1'))
      .set('Content-Type', 'image/jpeg')
      .send(Buffer.from('not an image at all'))
      .expect(422);
    const k = await upload('off1');
    expect(k).toMatch(/^attendance\/2026-12\/.+\.jpg$/);
    await get('off1', `/uploads/${'attendance-photo'}/${k.replace('attendance/', 'attendance/')}`).then((r) =>
      expect(r.status).toBe(200),
    );
    await get('hr1', `/uploads/attendance-photo/${k}`).then((r) => expect(r.status).toBe(403)); // hr1 không có attendance.write
  });

  it('rejects punches without GPS, without photo, or with someone else’s photo', async () => {
    await qrIn('off1', 'e1', 'in', { lat: undefined, lng: undefined }).then((r) =>
      expect(r.body.code).toBe('gps_required'),
    );
    await qrIn('off1', 'e1', 'in', { photoKey: undefined }).then((r) =>
      expect(r.body.code).toBe('photo_required'),
    );
    const otherPhoto = await upload('sc4');
    await qrIn('off1', 'e1', 'in', { photoKey: otherPhoto }).then((r) =>
      expect(r.body.code).toBe('photo_invalid'),
    );
  });

  it('refuses outside the shift window (early) and for out-of-scope people/sites', async () => {
    clock.at('2026-12-09T21:00:00Z'); // 04:00 VN, trước khung 06:00
    await qrIn('off1', 'e1', 'in').then((r) => expect(r.body.code).toBe('out_of_window'));
    clock.at('2026-12-10T00:10:00Z');
    await post('sc4', '/attendance/events', {
      idempotencyKey: key(),
      method: 'manual',
      kind: 'in',
      siteId: id('s1'),
      employeeId: id('e1'),
      note: 'quên thẻ',
      ...GEO,
    }).then((r) => expect(r.status).toBe(404));
    await post('off1', '/attendance/events', {
      idempotencyKey: key(),
      method: 'manual',
      kind: 'in',
      siteId: id('s1'),
      employeeId: id('e3'),
      note: 'quên thẻ',
      ...GEO,
    }).then((r) => expect(r.body.code).toBe('employee_not_found'));
  });

  it('records a check-in, is idempotent on retry, and blocks a second check-in', async () => {
    const k = key();
    const e1 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') } });
    const body = {
      idempotencyKey: k,
      method: 'qr',
      kind: 'in',
      siteId: id('s1'),
      qrToken: e1.qrToken,
      photoKey: await upload('off1'),
      ...GEO,
    };
    const first = await post('off1', '/attendance/events', body);
    expect(first.status).toBe(201);
    expect(first.body.status).toBe('missing_out');
    expect(first.body.postId).toBe(id('p1'));
    const again = await post('off1', '/attendance/events', body);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(first.body.id);
    expect(await fx.db.attendanceEvent.count({ where: { idempotencyKey: k } })).toBe(1);
    await qrIn('off1', 'e1', 'in').then((r) =>
      expect([r.status, r.body.code]).toEqual([409, 'already_checked_in']),
    );
    await post('sc4', '/attendance/events', body).then((r) => expect(r.status).toBe(409)); // người khác dùng lại khóa của mình
  });

  it('uses server time, not client time, and the append-only trigger blocks tampering', async () => {
    const ev = await fx.db.attendanceEvent.findFirstOrThrow({ where: { employeeId: id('e1'), kind: 'in' } });
    expect(ev.serverAt).toEqual(clock.t);
    await expect(
      fx.db.attendanceEvent.update({ where: { id: ev.id }, data: { note: 'sửa' } }),
    ).rejects.toThrow();
    await expect(fx.db.attendanceEvent.delete({ where: { id: ev.id } })).rejects.toThrow();
  });

  it('check-out needs its own window, then computes the day', async () => {
    clock.at('2026-12-10T08:00:00Z'); // 15:00 VN, chưa tới khung ra
    await qrIn('off1', 'e1', 'out').then((r) => expect(r.body.code).toBe('out_of_window'));
    clock.at('2026-12-10T12:05:00Z'); // 19:05 VN
    const out = await qrIn('off1', 'e1', 'out');
    expect(out.status).toBe(201);
    expect(out.body.status).toBe('late'); // vào 07:10, dung sai 5 phút
    const day = await fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id('e1') } });
    expect(Number(day.workUnits)).toBeCloseTo(1.5 * (715 / 720), 1);
    expect(day.lateMinutes).toBe(10);
    await qrIn('off1', 'e1', 'out').then((r) => expect(r.body.code).toBe('already_checked_out'));
  });

  it('refuses everything after the lock time', async () => {
    clock.at('2026-12-10T14:30:00Z'); // 21:30 VN, quá 19:00 + 120 phút
    await qrIn('off1', 'e5', 'in').then((r) => expect(r.body.code).toBe('locked'));
    await qrIn('off1', 'e5', 'out').then((r) => expect(['locked', 'no_checkin']).toContain(r.body.code));
  });

  it('manual: no reason needed, monthly cap on ad-hoc manual punches; void frees a mistaken punch before lock', async () => {
    clock.at('2026-12-10T00:20:00Z');
    const manual = (emp: string, extra: object = {}) =>
      post('off1', '/attendance/events', {
        idempotencyKey: key(),
        method: 'manual',
        kind: 'in',
        siteId: id('s1'),
        employeeId: id(emp),
        ...GEO,
        ...extra,
      });
    const ok = await manual('e5'); // không cần lý do

    expect(ok.status).toBe(201);
    expect(ok.body.flags.list ?? ok.body.flags).toContain('manual');
    await post('off1', `/attendance/events/${ok.body.id}/void`, { reason: 'x' }).then((r) =>
      expect(r.body.code).toBe('reason_required'),
    );
    const v = await post('off1', `/attendance/events/${ok.body.id}/void`, { reason: 'chấm nhầm người' });
    expect(v.status).toBe(201);
    expect(
      (await post('off1', `/attendance/events/${ok.body.id}/void`, { reason: 'chấm nhầm người' })).body
        .duplicate,
    ).toBe(true);
    expect((await fx.db.attendanceDay.findFirstOrThrow({ where: { employeeId: id('e5') } })).status).toBe(
      'absent',
    );
    const again = await manual('e5', { note: 'chấm lại đúng người' });
    expect(again.status).toBe(201); // lượt thứ 2 trong tháng (hạn mức 2)
    await manual('e5', { note: 'lượt thứ ba' }).then((r) =>
      expect([r.status, r.body.code]).toEqual([429, 'manual_cap_reached']),
    );
    clock.at('2026-12-10T14:30:00Z');
    await post('off1', `/attendance/events/${again.body.id}/void`, { reason: 'muộn rồi mới hủy' }).then((r) =>
      expect(r.body.code).toBe('locked'),
    );
  });

  it('remote check-in only for single-guard sites, needs the right permission and a call note, no GPS needed', async () => {
    clock.at('2026-12-10T00:30:00Z');
    const remote = (user: string, siteKey: string, extra: object = {}) =>
      post(user, '/attendance/events', {
        idempotencyKey: key(),
        method: 'remote',
        kind: 'in',
        siteId: id(siteKey),
        employeeId: id('e2'),
        ...extra,
      });
    await remote('off1', 's1').then((r) => expect(r.body.code).toBe('not_single_guard'));
    await remote('off1', 's2').then((r) => expect(r.body.code).toBe('call_note_required'));
    await remote('hr1', 's2', { note: 'đã gọi điện xác nhận' }).then((r) => expect(r.status).toBe(403));
    const ok = await remote('off1', 's2', {
      note: 'gọi 07:25, bảo vệ xác nhận đã nhận ca',
      callAt: '2026-12-10T00:25:00.000Z',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.method).toBe('remote');
    const row = await fx.db.attendanceEvent.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect((row.flags as { list: string[]; callAt: string }).list).toContain('remote');
    expect((row.flags as { callAt: string }).callAt).toBe('2026-12-10T00:25:00.000Z');
  });

  it('only one of two parallel check-ins for the same person wins', async () => {
    await fx.db.employee.update({ where: { id: id('e5') }, data: { status: 'active' } });
    await fx.db.attendanceEvent.findMany({ where: { employeeId: id('e5') } });
    // e5 đã có lượt vào hợp lệ ở bước trước; dùng e1 sau khi thêm ca mới cho ngày hôm sau
    clock.at('2026-12-11T00:10:00Z');
    await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e1'),
        siteId: id('s1'),
        shiftTemplateId: id('shift'),
        workDate: new Date('2026-12-11T00:00:00Z'),
      },
    });
    const res = await Promise.all([
      qrIn('off1', 'e1', 'in'),
      qrIn('off1', 'e1', 'in'),
      qrIn('off1', 'e1', 'in'),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(
      await fx.db.attendanceEvent.count({ where: { employeeId: id('e1'), kind: 'in', serverAt: clock.t } }),
    ).toBe(1);
  });

  it('blocks suspended people and invalidates the QR card when someone leaves', async () => {
    clock.at('2026-12-11T00:20:00Z');
    const e1 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') } });
    await fx.db.employee.update({ where: { id: id('e1') }, data: { status: 'suspended' } });
    await post('off1', '/attendance/events', {
      idempotencyKey: key(),
      method: 'manual',
      kind: 'out',
      siteId: id('s1'),
      employeeId: id('e1'),
      note: 'thử khi tạm nghỉ',
      ...GEO,
    }).then((r) => expect(r.body.code).toBe('employee_inactive'));
    await fx.db.employee.update({ where: { id: id('e1') }, data: { status: 'active' } });
    await post('hr1', '/employees/' + id('e1'), {}).catch(() => undefined);
    await request(app.getHttpServer())
      .patch(`/employees/${id('e1')}`)
      .set(await auth('hr1'))
      .send({ status: 'abandoned' })
      .expect(200);
    await post('off1', '/attendance/events', {
      idempotencyKey: key(),
      method: 'qr',
      kind: 'out',
      siteId: id('s1'),
      qrToken: e1.qrToken,
      photoKey: await upload('off1'),
      ...GEO,
    }).then((r) => expect(r.body.code).toBe('employee_not_found'));
  });

  it('board shows per-post headcount (định biên) with gaps', async () => {
    clock.at('2026-12-10T00:40:00Z');
    const r = await get('off1', `/attendance/sites/${id('s1')}/board`);
    expect(r.status).toBe(200);
    const shift = r.body.shifts.find((s: { workDate: string }) => s.workDate === WD);
    expect(shift.canCheckIn).toBe(true);
    const gate = shift.posts.find((p: { name: string }) => p.name === 'Cổng chính');
    expect(gate).toMatchObject({ required: 2, rostered: 2 });
    expect(gate.gap).toBe(2 - gate.checkedIn);
    const kho = shift.posts.find((p: { name: string }) => p.name === 'Kho');
    expect(kho.required).toBeNull(); // Thứ Năm không nằm trong weekdays [1]
    // Biên chế của mục tiêu chưa có lịch ca này: gợi ý xếp ca (người đã có ca không nằm trong danh sách).
    const rostered = new Set(shift.people.map((p: { employeeId: string }) => p.employeeId));
    expect(Array.isArray(shift.unrostered)).toBe(true);
    for (const u of shift.unrostered as { employeeId: string }[])
      expect(rostered.has(u.employeeId)).toBe(false);
    await get('sc4', `/attendance/sites/${id('s1')}/board`).then((x) => expect(x.status).toBe(404));
  });

  it('lists the actor’s own history for a day', async () => {
    const r = await get('off1', `/attendance/history?workDate=${WD}`);
    expect(r.body.length).toBeGreaterThan(3);
  });

  it('shift board ops: absence (leave → day status), swap to a replacement, out-of-geofence is flagged not refused, face punch', async () => {
    const D = '2026-12-12';
    clock.at('2026-12-12T00:10:00Z'); // 07:10 VN
    const r2 = await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e2'),
        siteId: id('s1'),
        postId: id('p1'),
        shiftTemplateId: id('shift'),
        workDate: new Date(`${D}T00:00:00Z`),
      },
    });
    // Báo nghỉ có phép → công ngày `leave`; bỏ báo nghỉ → `absent` khi chưa chấm.
    await post('off1', `/attendance/roster/${r2.id}/absence`, { kind: 'leave', note: 'ốm' }).then((r) =>
      expect(r.status).toBe(201),
    );
    const day = () => fx.db.attendanceDay.findFirstOrThrow({ where: { rosterEntryId: r2.id } });
    expect((await day()).status).toBe('leave');
    await request(app.getHttpServer())
      .delete(`/attendance/roster/${r2.id}/absence`)
      .set(await auth('off1'))
      .expect(200);
    expect((await day()).status).toBe('absent');
    await post('sc4', `/attendance/roster/${r2.id}/absence`, { kind: 'absent' }).then((r) =>
      expect(r.status).toBe(404),
    );

    // Đổi ca: không đổi cho chính mình; đổi cho e5 → ca gốc `cancelled/swapped`, e5 nhận ca nguồn `swap`.
    await post('off1', `/attendance/roster/${r2.id}/swap`, { employeeId: id('e2') }).then((r) =>
      expect(r.body.code).toBe('same_employee'),
    );
    const sw = await post('off1', `/attendance/roster/${r2.id}/swap`, {
      employeeId: id('e5'),
      note: 'đổi ca',
    });
    expect(sw.status).toBe(201);
    const repl = sw.body.replacement.rosterEntryId as string;
    expect(await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: r2.id } })).toMatchObject({
      status: 'cancelled',
      absence: 'swapped',
    });
    expect(await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: repl } })).toMatchObject({
      status: 'planned',
      source: 'swap',
      postId: id('p1'),
    });
    await post('off1', `/attendance/roster/${r2.id}/swap`, { employeeId: id('e5') }).then((r) =>
      expect(r.body.code).toBe('not_planned'),
    );
    const board = (await get('off1', `/attendance/sites/${id('s1')}/board`)).body;
    expect(board.site).toMatchObject({ radiusM: 150, lat: 10.78 });
    const sh = board.shifts.find((x: { workDate: string }) => x.workDate === D);
    const byEntry = (rid: string) =>
      sh.people.find((p: { rosterEntryId: string }) => p.rosterEntryId === rid);
    expect(byEntry(r2.id)).toMatchObject({ absence: 'swapped', hasPhoto: false });
    expect(byEntry(repl)).toMatchObject({ source: 'swap', state: 'not_in' });
    expect(sh.posts.find((p: { name: string }) => p.name === 'Cổng chính').rostered).toBe(1);

    // Chọn tay theo lịch: không cần lý do; ngoài bán kính vẫn ghi, gắn cờ và mở cảnh báo cho quản lý.
    const far = await post('off1', '/attendance/events', {
      idempotencyKey: key(),
      method: 'manual',
      kind: 'in',
      siteId: id('s1'),
      employeeId: id('e5'),
      rosterEntryId: repl,
      lat: 10.79,
      lng: 106.7,
      gpsAccuracyM: 10,
    });
    expect(far.status).toBe(201);
    expect(far.body.flags.list).toEqual(expect.arrayContaining(['manual', 'out_of_geofence']));
    const ev = await fx.db.attendanceEvent.findUniqueOrThrow({ where: { id: far.body.id } });
    expect(ev.flags).toMatchObject({ radiusM: 150 });
    // Hành chính chi nhánh được báo (chuông) kèm tên mục tiêu, nhân viên, khoảng cách.
    const geoNotice = await fx.db.notification.findFirstOrThrow({
      where: { userId: id('u_hr1'), payload: { path: '$.alertKind', equals: 'out_of_geofence' } },
    });
    expect(geoNotice.payload).toMatchObject({ kind: 'alert', level: 2, expected: 150, employeeId: id('e5') });
    expect((geoNotice.payload as { siteName?: string }).siteName).toBeTruthy();
    expect(far.body.flags.list).not.toContain('manual_adhoc');
    const b2 = (await get('off1', `/attendance/sites/${id('s1')}/board`)).body;
    const p2 = b2.shifts
      .find((x: { workDate: string }) => x.workDate === D)
      .people.find((p: { rosterEntryId: string }) => p.rosterEntryId === repl);
    expect(p2.outOfRangeM).toBeGreaterThan(1000);
    const alert = await fx.db.alert.findFirstOrThrow({
      where: { kind: 'out_of_geofence', employeeId: id('e5') },
    });
    expect(alert).toMatchObject({ expected: 150, level: 2, status: 'open' });
    expect(alert.actual).toBeGreaterThan(1000);
    // Ca đã có lượt chấm: không báo nghỉ được nữa.
    await post('off1', `/attendance/roster/${repl}/absence`, { kind: 'absent' }).then((r) =>
      expect(r.body.code).toBe('has_punches'),
    );

    // Khuôn mặt: bắt buộc ảnh; có ảnh thì ghi, gắn cờ chờ so khớp.
    clock.at('2026-12-12T11:40:00Z'); // 18:40 VN, khung chấm ra
    const face = (extra: object) =>
      post('off1', '/attendance/events', {
        idempotencyKey: key(),
        method: 'face',
        kind: 'out',
        siteId: id('s1'),
        employeeId: id('e5'),
        rosterEntryId: repl,
        ...GEO,
        ...extra,
      });
    await face({}).then((r) => expect(r.body.code).toBe('photo_required'));
    const ok = await face({ photoKey: await upload('off1') });
    expect(ok.status).toBe(201);
    expect(ok.body.flags.list).toEqual(expect.arrayContaining(['face', 'face_unverified']));
    expect(ok.body.flags.list).not.toContain('out_of_geofence');

    // Ảnh hồ sơ: 404 khi chưa có; có ảnh thì người trong phạm vi xem được, người ngoài phạm vi không.
    await get('off1', `/attendance/sites/${id('s1')}/photos/${id('e5')}`).then((r) =>
      expect(r.status).toBe(404),
    );
    const e5 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e5') } });
    await fx.db.person.update({ where: { id: e5.personId }, data: { photoKey: await upload('off1') } });
    await get('off1', `/attendance/sites/${id('s1')}/photos/${id('e5')}`).then((r) =>
      expect(r.status).toBe(200),
    );
    await get('sc4', `/attendance/sites/${id('s1')}/photos/${id('e5')}`).then((r) =>
      expect(r.status).toBe(404),
    );
    // Cán bộ trực ca chụp/cập nhật ảnh hồ sơ cho người tại mục tiêu mình; ngoài phạm vi thì không.
    const put = async (u: string, site: string, emp: string) =>
      request(app.getHttpServer())
        .post(`/attendance/sites/${id(site)}/photos/${id(emp)}`)
        .set(await auth(u))
        .set('Content-Type', 'image/jpeg')
        .send(JPEG);
    const before = (await fx.db.person.findUniqueOrThrow({ where: { id: e5.personId } })).photoKey;
    expect((await put('off1', 's1', 'e5')).status).toBe(201);
    const after = (await fx.db.person.findUniqueOrThrow({ where: { id: e5.personId } })).photoKey;
    expect(after).not.toBe(before);
    expect((await put('sc4', 's1', 'e5')).status).toBe(404);
    expect((await put('off1', 's1', 'e4')).status).toBe(404); // không có lịch/biên chế tại s1
    expect(await fx.db.auditLog.count({ where: { action: 'employee.photo', entityId: id('e5') } })).toBe(1);
  });

  it('people arriving by dispatch/swap can check in when they arrive (no check-in window, not late)', async () => {
    clock.at('2026-12-13T06:00:00Z'); // 13:00 VN, quá khung vào 06:00–08:00
    const r = await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e2'),
        siteId: id('s1'),
        shiftTemplateId: id('shift'),
        workDate: new Date('2026-12-13T00:00:00Z'),
      },
    });
    const punch = () =>
      post('off1', '/attendance/events', {
        idempotencyKey: key(),
        method: 'manual',
        kind: 'in',
        siteId: id('s1'),
        employeeId: id('e2'),
        rosterEntryId: r.id,
        ...GEO,
      });
    await punch().then((x) => expect(x.body.code).toBe('out_of_window'));
    const b1 = (await get('off1', `/attendance/sites/${id('s1')}/board`)).body;
    const pr = (b: { shifts: { people: { rosterEntryId: string; canCheckIn: boolean }[] }[] }) =>
      b.shifts.flatMap((x) => x.people).find((p) => p.rosterEntryId === r.id)!;
    expect(pr(b1).canCheckIn).toBe(false);
    await fx.db.rosterEntry.update({ where: { id: r.id }, data: { source: 'dispatch' } });
    expect(pr((await get('off1', `/attendance/sites/${id('s1')}/board`)).body).canCheckIn).toBe(true);
    const ok = await punch();
    expect(ok.status).toBe(201);
    const day = await fx.db.attendanceDay.findFirstOrThrow({ where: { rosterEntryId: r.id } });
    expect(day.lateMinutes).toBe(0);
  });

  it('arrivals: check-in assigns a post; an extra dispatched person can be released, freeing the staff request', async () => {
    clock.at('2026-12-13T06:30:00Z');
    const day = new Date('2026-12-13T00:00:00Z');
    const arrive = async (emp: string) => {
      const entry = await fx.db.rosterEntry.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          shiftTemplateId: id('shift'),
          workDate: day,
          source: 'dispatch',
        },
      });
      const d = await fx.db.dispatch.create({
        data: {
          employeeId: id(emp),
          toSiteId: id('s1'),
          fromAt: clock.now(),
          toAt: new Date(clock.now().getTime() + 3600_000),
          status: 'active',
          requestedBy: id('u_off1'),
          rosterEntryId: entry.id,
        },
      });
      return { entry, d };
    };
    const a = await arrive('e3');
    const b = await arrive('e4');
    const req = await fx.db.alert.create({
      data: {
        kind: 'staff_request',
        siteId: id('s1'),
        workDate: day,
        shiftTemplateId: id('shift'),
        expected: 1,
        level: 1,
        status: 'resolved',
        openedAt: clock.now(),
        resolution: { action: 'reassign', dispatchIds: [a.d.id, b.d.id] },
      },
    });
    // Chấm vào kèm vị trí gác: ca chưa có vị trí được gán vị trí đã chọn.
    const r = await post('off1', '/attendance/events', {
      idempotencyKey: key(),
      method: 'manual',
      kind: 'in',
      siteId: id('s1'),
      employeeId: id('e3'),
      rosterEntryId: a.entry.id,
      postId: id('p1'),
      ...GEO,
    });
    expect(r.status).toBe(201);
    expect((await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: a.entry.id } })).postId).toBe(id('p1'));
    // Người đã chấm vào không trả về được; người dư chưa chấm thì trả về được.
    await post('off1', `/attendance/roster/${a.entry.id}/release`, {}).then((x) =>
      expect(x.status).toBe(422),
    );
    const rel = await post('off1', `/attendance/roster/${b.entry.id}/release`, { note: 'điều dư' });
    expect(rel.status).toBe(201);
    expect((await fx.db.rosterEntry.findUniqueOrThrow({ where: { id: b.entry.id } })).status).toBe(
      'cancelled',
    );
    expect((await fx.db.dispatch.findUniqueOrThrow({ where: { id: b.d.id } })).status).toBe('cancelled');
    const after = await fx.db.alert.findUniqueOrThrow({ where: { id: req.id } });
    expect(after.resolution).toMatchObject({ dispatchIds: [a.d.id] });
    await post('off1', `/attendance/roster/${b.entry.id}/release`, {}).then((x) =>
      expect(x.status).not.toBe(201),
    );
    // Người theo lịch (không phải điều động) không trả về được.
    const plan = await fx.db.rosterEntry.findFirstOrThrow({
      where: { siteId: id('s1'), source: 'plan', status: 'planned' },
    });
    await post('off1', `/attendance/roster/${plan.id}/release`, {}).then((x) =>
      expect(x.status).toBeGreaterThanOrEqual(400),
    );
  });
});
