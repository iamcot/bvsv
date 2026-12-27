import { createServer, type Server } from 'node:http';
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
/** Thứ Sáu 25/12/2026, 09:30 giờ Việt Nam (trễ). */
let nowIso = '2026-12-25T02:30:00Z';
class TestClock extends Clock {
  override now() {
    return new Date(nowIso);
  }
}
const img = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 1)]);

/** Dịch vụ face giả: mọi ảnh là cùng một khuôn mặt tốt. */
function fakeFace(): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    req.on('data', () => undefined);
    req.on('end', () => {
      if (req.url === '/health') return void res.end('{"ok":true}');
      const quality = { faceRatio: 0.45, blur: 120, brightness: 130, yaw: 0.02, roll: 1 };
      res.end(
        JSON.stringify({ faces: [{ bbox: [0, 0, 1, 1], score: 0.95, embedding: [1, 0, 0, 0], quality }] }),
      );
    });
  });
  return new Promise((r) =>
    server.listen(0, '127.0.0.1', () =>
      r({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` }),
    ),
  );
}

describe.skipIf(!hasDb)('staff self check-in (real DB, fake face service)', () => {
  let app: INestApplication;
  let fx: Fixture;
  let fake: Server;
  const tokens: Record<string, string> = {};
  const id = (k: string) => fx.ids[k] as string;
  const call = (who: string, m: 'post' | 'get' | 'put' | 'delete', url: string, body?: Buffer | object) => {
    const r = request(app.getHttpServer())[m](url).set('Authorization', `Bearer ${tokens[who]}`);
    if (Buffer.isBuffer(body)) return r.set('Content-Type', 'image/jpeg').send(body);
    return body ? r.send(body) : r;
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'bvsv-staff-'));
    const f = await fakeFace();
    fake = f.server;
    process.env.FACE_SERVICE_URL = f.url;
    fx = await seedFixture();
    // hr1 là cán bộ văn phòng: tài khoản gắn hồ sơ e2 (đơn vị cn1).
    await fx.db.user.update({ where: { id: id('u_hr1') }, data: { employeeId: id('e2') } });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(new TestClock())
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    for (const who of ['admin', 'hr1', 'hrhead', 'off1']) {
      const r = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ username: who, password: PASSWORD });
      tokens[who] = r.body.accessToken as string;
    }
  });

  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
    fake?.close();
  });

  it('defaults to face + 30 km and only rule writers change it', async () => {
    const me = await call('hr1', 'get', '/staff-attendance/me').expect(200);
    expect(me.body).toMatchObject({ linked: true, method: 'face', radiusM: 30000, face: 'none' });
    expect((await call('off1', 'get', '/staff-attendance/me').expect(200)).body.linked).toBe(false);
    await call('off1', 'put', '/staff-attendance/config', {}).expect(403);
    // Tọa độ công ty: đơn vị con dùng theo.
    await call('admin', 'put', `/staff-attendance/workplaces/${id('co')}`, {
      lat: 10.776,
      lng: 106.7,
      address: 'Trụ sở',
    }).expect(200);
    expect((await call('hr1', 'get', '/staff-attendance/me')).body.workplace.name).toBe('co');
  });

  it('records a late, far-away face check-in with full credit and flags only', async () => {
    const photo = await call('hr1', 'post', '/staff-attendance/me/photo', img()).expect(201);
    const body = {
      idempotencyKey: 'staff-in-0001',
      kind: 'in',
      lat: 21.03,
      lng: 105.85,
      photoKey: photo.body.photoKey as string,
    };
    const r = await call('hr1', 'post', '/staff-attendance/me/punch', body).expect(201);
    expect(r.body.flags).toEqual(['late', 'face_unverified', 'out_of_range']);
    expect((await call('hr1', 'post', '/staff-attendance/me/punch', body)).body.duplicate).toBe(true);
    await call('hr1', 'post', '/staff-attendance/me/punch', {
      ...body,
      idempotencyKey: 'staff-in-0002',
    }).expect(409);
    const me = await call('hr1', 'get', '/staff-attendance/me');
    expect(me.body.today).toMatchObject({ workUnits: 1 });
  });

  it('keeps every angle of one enrolment as a single item to approve', async () => {
    await call('hr1', 'post', '/staff-attendance/me/face?angle=front', img()).expect(201);
    await call('hr1', 'post', '/staff-attendance/me/face?angle=front', img()).expect(201);
    await call('hr1', 'post', '/staff-attendance/me/face?angle=left', img()).expect(201);
    const list = await call('hrhead', 'get', '/staff-attendance/face-requests').expect(200);
    expect(list.body.items).toHaveLength(1);
    // Ảnh thẳng gửi lại thay lượt cũ; góc trái thêm vào cùng lượt.
    expect(list.body.items[0].photoIds).toHaveLength(2);
  });

  it('lets HR approve a self-enrolled face once, then matches it', async () => {
    await call('hr1', 'post', '/staff-attendance/me/face', img()).expect(201);
    expect((await call('hr1', 'get', '/staff-attendance/me')).body.face).toBe('pending');
    const list = await call('hrhead', 'get', '/staff-attendance/face-requests').expect(200);
    const req = list.body.items[0] as { id: string };
    await call('hr1', 'post', `/staff-attendance/face-requests/${req.id}`, { approve: true }).expect(403);
    await call('hrhead', 'get', `/staff-attendance/face-requests/${req.id}/photo`).expect(200);
    const done = await call('hrhead', 'post', `/staff-attendance/face-requests/${req.id}`, {
      approve: true,
    }).expect(200);
    // Lượt chấm trước khi duyệt (chưa đối chiếu được) được so lại và gỡ cờ.
    expect(done.body.recheck.cleared).toBeGreaterThan(0);
    const again = await call('hrhead', 'post', '/staff-attendance/face-recheck').expect(200);
    expect(again.body.cleared).toBe(0);
    nowIso = '2026-12-25T09:00:00Z'; // 16:00 giờ VN
    const photo = await call('hr1', 'post', '/staff-attendance/me/photo', img()).expect(201);
    const r = await call('hr1', 'post', '/staff-attendance/me/punch', {
      idempotencyKey: 'staff-out-0001',
      kind: 'out',
      photoKey: photo.body.photoKey as string,
    }).expect(201);
    expect(r.body.flags).toEqual(['early_leave', 'no_gps']);
  });

  it('lets a person manage their own face; a new set replaces the old one after approval', async () => {
    const mine = () => call('hr1', 'get', '/staff-attendance/me/face').expect(200);
    const before = (await mine()).body as { status: string; samples: string[] };
    expect(before.status).toBe('enrolled');
    await call('hr1', 'post', '/staff-attendance/me/face', img()).expect(201);
    const pending = (await mine()).body.pending as string[];
    expect(pending).toHaveLength(1);
    await call('hr1', 'get', `/staff-attendance/me/face/${pending[0]}/photo`).expect(200);
    await call('off1', 'get', `/staff-attendance/me/face/${pending[0]}/photo`).expect(403);
    await call('hr1', 'delete', '/staff-attendance/me/face/pending').expect(200);
    expect((await mine()).body.pending).toHaveLength(0);

    await call('hr1', 'post', '/staff-attendance/me/face', img()).expect(201);
    const list = await call('hrhead', 'get', '/staff-attendance/face-requests').expect(200);
    expect(list.body.items[0].replaces).toBe(true);
    await call('hrhead', 'post', `/staff-attendance/face-requests/${list.body.items[0].id}`, {
      approve: true,
    }).expect(200);
    const after = (await mine()).body as { samples: string[] };
    expect(after.samples).toHaveLength(1);
    expect(after.samples).not.toEqual(before.samples);
  });

  it('recognises the signed-in person from a scan frame', async () => {
    const r = await call('hr1', 'post', '/staff-attendance/me/face/scan', img()).expect(200);
    expect(r.body).toEqual({ face: true, enrolled: true, matched: true });
    await call('off1', 'post', '/staff-attendance/me/face/scan', img()).expect(403);
  });

  it('returns where a punch was made to managers only', async () => {
    const log = await call('hrhead', 'get', '/staff-attendance/log?from=2026-12-01&to=2026-12-31').expect(
      200,
    );
    const punch = log.body.items[0].in as { id: string; hasGeo: boolean };
    expect(punch.hasGeo).toBe(true);
    const r = await call('hrhead', 'get', `/staff-attendance/punches/${punch.id}/location`).expect(200);
    expect(r.body.position).toMatchObject({ lat: expect.any(Number), lng: expect.any(Number) });
    expect(r.body.workplace).toBeTruthy();
    await call('off1', 'get', `/staff-attendance/punches/${punch.id}/location`).expect(403);
  });

  it('blocks far or unlocated punches only when the unit forbids them', async () => {
    const list = await call('admin', 'get', '/staff-attendance/workplaces').expect(200);
    const unit = (list.body.items as { orgUnitId: string; workplace: object | null }[]).find(
      (u) => u.workplace,
    )!;
    const put = (allowOutside: boolean) =>
      call('admin', 'put', `/staff-attendance/workplaces/${unit.orgUnitId}`, {
        ...unit.workplace,
        allowOutside,
      }).expect(200);
    await put(false);
    const photo = await call('hr1', 'post', '/staff-attendance/me/photo', img()).expect(201);
    const punch = (extra: object) =>
      call('hr1', 'post', '/staff-attendance/me/punch', {
        idempotencyKey: crypto.randomUUID(),
        kind: 'out',
        photoKey: photo.body.photoKey as string,
        ...extra,
      });
    expect((await punch({}).expect(422)).body.code).toBe('location_required');
    expect((await punch({ lat: 21.03, lng: 105.85 }).expect(422)).body.code).toBe('out_of_range_blocked');
    await put(true);
  });

  it('notifies the chosen people about a punch far from the workplace', async () => {
    const cfg = (await call('admin', 'get', '/staff-attendance/config')).body as Record<string, unknown>;
    const people = (await call('admin', 'get', '/staff-attendance/recipients').expect(200)).body as {
      id: string;
      username: string;
    }[];
    const hr = people.find((u) => u.username === 'hrhead')!;
    await call('admin', 'put', '/staff-attendance/config', { ...cfg, notifyUserIds: [hr.id] }).expect(200);
    const mine = async () =>
      (await call('hrhead', 'get', '/notifications?limit=50')).body as {
        payload: { kind: string; message?: string };
      }[];
    const before = (await mine()).filter((n) => n.payload.kind === 'staff_punch').length;
    const photo = await call('hr1', 'post', '/staff-attendance/me/photo', img()).expect(201);
    await call('hr1', 'post', '/staff-attendance/me/punch', {
      idempotencyKey: crypto.randomUUID(),
      kind: 'out',
      photoKey: photo.body.photoKey as string,
      lat: 21.03,
      lng: 105.85,
    }).expect(201);
    const got = (await mine()).filter((n) => n.payload.kind === 'staff_punch');
    expect(got).toHaveLength(before + 1);
    expect(got[0]!.payload.message).toContain('Ngoài vị trí');
  });

  it('shows the log to managers of the unit', async () => {
    const log = await call('hrhead', 'get', '/staff-attendance/log?from=2026-12-01&to=2026-12-31').expect(
      200,
    );
    expect(log.body.items).toHaveLength(1);
    expect(log.body.items[0]).toMatchObject({ date: '2026-12-25', workUnits: 1 });
    expect(log.body.items[0].flags).toContain('late');
    await call('off1', 'get', '/staff-attendance/log?from=2026-12-01&to=2026-12-31').expect(403);
  });

  it('counts self check-in days on the payroll timesheet', async () => {
    const r = await call('admin', 'get', '/payroll/timesheet?month=2026-12').expect(200);
    const row = (r.body.rows as { employeeId: string }[]).find((x) => x.employeeId === id('e2'));
    expect(row).toMatchObject({ staffDays: 1, workDays: 0 });
  });
});
