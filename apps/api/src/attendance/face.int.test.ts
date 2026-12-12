import { createServer, type Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { encryptField, loadEncryptionKey } from '@bvsv/db';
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
  override now() {
    return new Date('2026-12-10T00:10:00Z');
  }
}

/** Ảnh giả: byte 4 = người (id), byte 5 = nhiễu, byte 6 = kiểu lỗi (0 tốt, 1 mờ, 2 không có mặt, 3 hai người). */
const img = (who: number, noise = 0, defect = 0) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, who, noise, defect]), Buffer.alloc(100, 1)]);

/** Dịch vụ face giả: vector 8 chiều, mỗi người một trục, nhiễu nhỏ cùng người. */
function fakeFace(): Promise<{ server: Server; url: string }> {
  const server = createServer((req, res) => {
    if (req.url === '/health') return void res.end('{"ok":true}');
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const b = Buffer.concat(chunks);
      const [who = 0, noise = 0, defect = 0] = [b[4], b[5], b[6]];
      const emb = Array.from({ length: 8 }, (_, i) =>
        i === who ? 1 : i === (who + 1) % 8 ? noise / 100 : 0,
      );
      const norm = Math.hypot(...emb);
      const q = { faceRatio: 0.45, blur: defect === 1 ? 5 : 120, brightness: 130, yaw: 0.02, roll: 1 };
      const face = { bbox: [0, 0, 1, 1], score: 0.95, embedding: emb.map((v) => v / norm), quality: q };
      const faces = defect === 2 ? [] : defect === 3 ? [face, { ...face }] : [face];
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ faces }));
    });
  });
  return new Promise((r) =>
    server.listen(0, '127.0.0.1', () =>
      r({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}` }),
    ),
  );
}

describe.skipIf(!hasDb)('face enrolment (real DB, fake face service)', () => {
  let app: INestApplication;
  let fx: Fixture;
  let fake: Server;
  let token = '';
  const id = (k: string) => fx.ids[k] as string;
  const base = () => `/attendance/sites/${id('s1')}/faces`;
  const send = (m: 'post' | 'get' | 'delete', url: string, body?: Buffer | object) => {
    const r = request(app.getHttpServer())[m](url).set('Authorization', `Bearer ${token}`);
    if (Buffer.isBuffer(body)) return r.set('Content-Type', 'image/jpeg').send(body);
    return body ? r.send(body) : r;
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    process.env.STORAGE_DIR = mkdtempSync(join(tmpdir(), 'bvsv-face-'));
    const f = await fakeFace();
    fake = f.server;
    process.env.FACE_SERVICE_URL = f.url;
    fx = await seedFixture();
    // e2 có lịch tại s1 hôm nay nên thuộc mục tiêu với cán bộ.
    const shift = await fx.db.shiftTemplate.create({
      data: {
        code: 'F1',
        name: 'Ngày',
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
    await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e2'),
        siteId: id('s1'),
        shiftTemplateId: shift.id,
        workDate: new Date('2026-12-10T00:00:00Z'),
      },
    });
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(Clock)
      .useValue(new TestClock())
      .compile();
    app = mod.createNestApplication({ rawBody: false });
    configureApp(app);
    await app.init();
    token = (
      await request(app.getHttpServer()).post('/auth/login').send({ username: 'off1', password: PASSWORD })
    ).body.accessToken;
  });
  afterAll(async () => {
    await app?.close();
    fake?.close();
    delete process.env.FACE_SERVICE_URL;
    await closePrisma();
  });

  it('đăng ký: từ chối ảnh xấu, nhận ảnh tốt, bật nhận diện', async () => {
    await send('post', `${base()}/${id('e1')}`, img(1, 0, 2)).then((r) =>
      expect(r.body.code).toBe('face_quality'),
    );
    await send('post', `${base()}/${id('e1')}`, img(1, 0, 1)).then((r) =>
      expect(r.body.message).toMatch(/mờ/),
    );
    await send('post', `${base()}/${id('e1')}`, img(1, 0, 3)).then((r) =>
      expect(r.body.message).toMatch(/nhiều hơn một/),
    );
    const ok = await send('post', `${base()}/${id('e1')}?profile=1`, img(1));
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ count: 1, profile: true });
    const st = (await send('get', `${base()}/${id('e1')}`)).body;
    expect(st).toMatchObject({ available: true, status: 'enrolled', max: 5 });
    expect(st.samples).toHaveLength(1);
    expect(st.enrollMode).toBe('photo');
    const e1 = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') }, include: { person: true } });
    expect(e1.faceStatus).toBe('enrolled');
    expect(e1.person.photoKey).toMatch(/^people\/.+\/faces\//);
    // Vector lưu mã hóa, không phải JSON thô.
    const tpl = await fx.db.faceTemplate.findFirstOrThrow({ where: { employeeId: id('e1') } });
    expect(tpl.embeddingEnc.startsWith('v1.')).toBe(true);
  });

  it('đăng ký quét góc: ảnh quay ngang được nhận khi có ?angle, và chế độ đăng ký đọc từ chính sách', async () => {
    await fx.db.setting.upsert({
      where: { key: 'face.policy' },
      create: { key: 'face.policy', value: { enrollMode: 'guided' } },
      update: { value: { enrollMode: 'guided' } },
    });
    expect((await send('get', `${base()}/${id('e1')}`)).body.enrollMode).toBe('guided');
    await fx.db.setting.delete({ where: { key: 'face.policy' } });
    // Góc lạ rơi về 'front', không lỗi.
    const r = await send('post', `${base()}/${id('e1')}?angle=left`, img(1, 2));
    expect(r.status).toBe(201);
    await send('delete', `${base()}/${id('e1')}/${r.body.id}`).then((x) => expect(x.status).toBe(200));
  });

  it('chặn đăng ký nhầm: ảnh giống người khác cùng mục tiêu', async () => {
    const r = await send('post', `${base()}/${id('e2')}`, img(1, 3));
    expect(r.status).toBe(422);
    expect(r.body.code).toBe('face_duplicate');
    expect((await send('post', `${base()}/${id('e2')}`, img(2))).status).toBe(201);
  });

  it('thử nhận diện: khớp, gần giống, không khớp; kèm người giống nhất', async () => {
    const same = (await send('post', `${base()}/${id('e1')}/test`, img(1, 5))).body;
    expect(same).toMatchObject({ verdict: 'match', enrolled: true });
    expect(same.top[0].employeeId).toBe(id('e1'));
    const other = (await send('post', `${base()}/${id('e1')}/test`, img(2))).body;
    expect(other.verdict).toBe('mismatch');
    expect(other.top[0].employeeId).toBe(id('e2')); // ảnh này thật ra là e2
    const gray = (await send('post', `${base()}/${id('e1')}/test`, img(1, 220))).body;
    expect(gray.verdict).toBe('gray');
  });

  it('quét 1:N: trả người giống nhất trong mục tiêu; mục tiêu ngoài phạm vi 404', async () => {
    const r = await send('post', `${base()}/match`, img(2, 3));
    expect(r.status).toBe(200);
    expect(r.body.faces).toHaveLength(1);
    expect(r.body.faces[0].top[0]).toMatchObject({ employeeId: id('e2'), verdict: 'match' });
    expect(r.body.faces[0]).toMatchObject({ result: 'match', auto: true });
    expect(r.body.faces[0].top[0].inSite).toBe(true);
    // Vùng xám: không tự chấm. Ngưỡng tự chấm đọc từ chính sách.
    const g = (await send('post', `${base()}/match`, img(0, 40))).body.faces[0];
    expect(g).toMatchObject({ result: 'gray', auto: false });
    expect((await send('post', `${base()}/match`, img(2, 0, 2))).body.faces).toHaveLength(0);
    await send('post', `/attendance/sites/${id('s3')}/faces/match`, img(1)).then((x) =>
      expect(x.status).toBe(404),
    );
  });

  it('nhóm nhận diện mở rộng: nhận ra người ở mục tiêu khác trong quyền cán bộ, nhưng không tự chấm', async () => {
    const link = await fx.db.userSite.findFirstOrThrow({ where: { site: { id: id('s1') } } });
    const extra = await fx.db.userSite.create({
      data: { userId: link.userId, siteId: id('s2'), fromDate: link.fromDate, toDate: link.toDate },
    });
    // e3 biên chế ở s2 (cùng chi nhánh với cán bộ), không có lịch ở s1.
    const asg = await fx.db.assignment.create({
      data: { employeeId: id('e3'), siteId: id('s2'), fromDate: new Date('2025-01-01T00:00:00Z') },
    });
    try {
      // Mẫu của e3 ghi thẳng DB.
      const emb = Array.from({ length: 8 }, (_, i) => (i === 3 ? 1 : 0));
      await fx.db.faceTemplate.create({
        data: {
          employeeId: id('e3'),
          embeddingEnc: encryptField(JSON.stringify(emb), loadEncryptionKey()),
          modelVersion: 'test',
        },
      });
      await fx.db.employee.update({ where: { id: id('e3') }, data: { faceStatus: 'enrolled' } });
      // Ngữ cảnh quyền của cán bộ cấp mục tiêu được cache: đổi epoch để nạp lại phạm vi.
      await app.get(KV).incr('scope:epoch', 3600);
      const m = (await send('post', `${base()}/match`, img(3, 2))).body.faces[0];
      expect(m.top[0]).toMatchObject({ employeeId: id('e3'), inSite: false });
      expect(m).toMatchObject({ result: 'match', auto: false });
      // Nhân viên của chính mục tiêu vẫn tự chấm được.
      expect((await send('post', `${base()}/match`, img(2, 3))).body.faces[0]).toMatchObject({ auto: true });
    } finally {
      await fx.db.userSite.delete({ where: { id: extra.id } });
      await app.get(KV).incr('scope:epoch', 3600);
      await fx.db.assignment.delete({ where: { id: asg.id } });
      await fx.db.faceTemplate.deleteMany({ where: { employeeId: id('e3') } });
      await fx.db.employee.update({ where: { id: id('e3') }, data: { faceStatus: 'none' } });
    }
  });

  it('chấm bằng khuôn mặt: máy chủ so khớp, ghi điểm và cờ', async () => {
    const shift = await fx.db.shiftTemplate.findFirstOrThrow({ where: { code: 'F1' } });
    await fx.db.rosterEntry.create({
      data: {
        employeeId: id('e1'),
        siteId: id('s1'),
        shiftTemplateId: shift.id,
        workDate: new Date('2026-12-10T00:00:00Z'),
      },
    });
    const upload = async (b: Buffer) =>
      (await send('post', '/uploads/attendance-photo', b)).body.photoKey as string;
    const punch = async (b: Buffer, kind: 'in' | 'out') =>
      send('post', '/attendance/events', {
        idempotencyKey: `face-${kind}-${Math.random().toString(36).slice(2)}-xxxx`,
        method: 'face',
        kind,
        siteId: id('s1'),
        employeeId: id('e1'),
        photoKey: await upload(b),
        lat: 10.78,
        lng: 106.7,
        gpsAccuracyM: 10,
      });
    await fx.db.site.update({ where: { id: id('s1') }, data: { lat: 10.78, lng: 106.7, radiusM: 150 } });
    const ok = await punch(img(1, 4), 'in');
    expect(ok.status).toBe(201);
    expect(ok.body.flags.list).not.toContain('face_unverified');
    expect(ok.body.flags.list).not.toContain('face_mismatch');
    const row = await fx.db.attendanceEvent.findUniqueOrThrow({ where: { id: ok.body.id } });
    expect(row.faceScore).toBeGreaterThan(0.9);
    // Ảnh của người khác: vẫn ghi (cán bộ quyết định) nhưng gắn cờ để hậu kiểm.
    await send('post', `/attendance/events/${ok.body.id}/void`, { reason: 'Chấm nhầm' }).then((r) =>
      expect(r.status).toBe(201),
    );
    const bad = await punch(img(5), 'in');
    expect(bad.status).toBe(201);
    expect(bad.body.flags.list).toContain('face_mismatch');
  });

  it('nhận diện 1:N: chấm mặt trước, tự ra người; vùng xám hiện gợi ý; lạ thì chọn tay', async () => {
    const identify = async (b: Buffer) => {
      const up = (await send('post', '/uploads/attendance-photo', b)).body.photoKey as string;
      return send('post', `/attendance/sites/${id('s1')}/faces-identify`, { photoKey: up });
    };
    const m1 = (await identify(img(1, 4))).body;
    expect(m1.result).toBe('match');
    expect(m1.candidates[0]).toMatchObject({ employeeId: id('e1'), verdict: 'match' });
    expect((await identify(img(2))).body.candidates[0].employeeId).toBe(id('e2'));
    const g = (await identify(img(0, 40))).body;
    expect(g.result).toBe('gray');
    expect(g.candidates[0].employeeId).toBe(id('e1'));
    const none = (await identify(img(6))).body;
    expect(none).toMatchObject({ result: 'none', reason: 'no_match', candidates: [] });
    expect((await identify(img(1, 0, 2))).body).toMatchObject({ result: 'none', reason: 'no_face' });
    // Ảnh không phải của người tải: từ chối.
    const r = await send('post', `/attendance/sites/${id('s1')}/faces-identify`, {
      photoKey: 'attendance/2026-12/someone-else/aaaaaaaaaaaaaaaaaaaa.jpg',
    });
    expect(r.status).toBe(400);
  });

  it('cờ chấm mặt: cảnh báo, hậu kiểm duyệt/loại, gộp vùng xám, chính sách chặn', async () => {
    const punch = async (b: Buffer, kind: 'in' | 'out', emp = 'e1') => {
      const photoKey = (await send('post', '/uploads/attendance-photo', b)).body.photoKey as string;
      return send('post', '/attendance/events', {
        idempotencyKey: `face-r-${kind}-${Math.random().toString(36).slice(2)}-xxxx`,
        method: 'face',
        kind,
        siteId: id('s1'),
        employeeId: id(emp),
        photoKey,
        lat: 10.78,
        lng: 106.7,
        gpsAccuracyM: 10,
      });
    };
    // Lượt `face_mismatch` ở test trước đã sinh cảnh báo mức cao.
    const mm = await fx.db.alert.findMany({ where: { kind: 'face_mismatch' } });
    expect(mm).toHaveLength(1);
    expect(mm[0]).toMatchObject({ level: 3, status: 'open', employeeId: id('e1') });
    const list = (await send('get', '/attendance/face-reviews?status=pending')).body;
    const bad = list.items.find((x: { flags: string[] }) => x.flags.includes('face_mismatch'));
    expect(bad).toMatchObject({ employee: expect.any(String), status: 'pending' });
    expect(bad.faceScore).toBeLessThan(0.3);
    // Lọc theo cờ.
    expect(
      (await send('get', '/attendance/face-reviews?status=pending&flag=face_gray')).body.items,
    ).toHaveLength(0);
    // Loại: bắt buộc lý do; hủy lượt chấm bằng sự kiện void, lượt gốc giữ nguyên.
    await send('post', `/attendance/events/${bad.id}/face-review`, { decision: 'rejected' }).then((r) =>
      expect(r.body.code).toBe('reason_required'),
    );
    await send('post', `/attendance/events/${bad.id}/face-review`, {
      decision: 'rejected',
      note: 'Không phải nhân viên này',
    }).then((r) => expect(r.status).toBe(200));
    expect(await fx.db.attendanceEvent.count({ where: { kind: 'void', voidsEventId: bad.id } })).toBe(1);
    await send('post', `/attendance/events/${bad.id}/face-review`, { decision: 'approved' }).then((r) =>
      expect(r.body.code).toBe('already_reviewed'),
    );
    expect((await send('get', '/attendance/face-reviews?status=rejected')).body.items).toHaveLength(1);

    // Nhận diện 1:N tự chấm: điểm cao, đúng pool → ghi luôn (kèm điểm), hoàn tác được bằng void.
    const autoBody = async (b: Buffer) => ({
      photoKey: (await send('post', '/uploads/attendance-photo', b)).body.photoKey as string,
      auto: {
        idempotencyKey: `auto-${Math.random().toString(36).slice(2)}-xxxx`,
        kind: 'in',
        lat: 10.78,
        lng: 106.7,
        gpsAccuracyM: 10,
      },
    });
    const auto = (
      await send('post', `/attendance/sites/${id('s1')}/faces-identify`, await autoBody(img(1, 4)))
    ).body;
    expect(auto.result).toBe('match');
    expect(auto.autoPunched).toMatchObject({ kind: 'in', method: 'face' });
    expect(
      (await fx.db.attendanceEvent.findUniqueOrThrow({ where: { id: auto.autoPunched.id } })).faceScore,
    ).toBeGreaterThan(0.9);
    await send('post', `/attendance/events/${auto.autoPunched.id}/void`, { reason: 'Hoàn tác tự chấm' }).then(
      (r) => expect(r.status).toBe(201),
    );
    // Người nhận ra nhưng ngoài phạm vi chấm của cán bộ: không tự chấm, trả lỗi để chọn tay.
    const out = (await send('post', `/attendance/sites/${id('s1')}/faces-identify`, await autoBody(img(2))))
      .body;
    expect(out.autoPunched).toBeNull();
    expect(out.autoError.code).toBe('employee_not_found');
    // Ngưỡng tự chấm cao hơn điểm khớp: không tự chấm.
    await fx.db.setting.upsert({
      where: { key: 'face.policy' },
      create: { key: 'face.policy', value: { autoScore: 0.95 } },
      update: { value: { autoScore: 0.95 } },
    });
    const high = (
      await send('post', `/attendance/sites/${id('s1')}/faces-identify`, await autoBody(img(1, 40)))
    ).body;
    expect(high.result).toBe('match');
    expect(high.autoPunched).toBeNull();
    await fx.db.setting.delete({ where: { key: 'face.policy' } });

    // Vùng xám: gộp thành một cảnh báo mức thấp theo mục tiêu/ca/ngày.
    const g1 = await punch(img(1, 220), 'in');
    expect(g1.body.flags.list).toContain('face_gray');
    await send('post', `/attendance/events/${g1.body.id}/face-review`, {
      decision: 'rejected',
      note: 'Ảnh mờ, chấm lại',
    }).then((r) => expect(r.status).toBe(200));
    const g2 = await punch(img(1, 220), 'in');
    expect(g2.status).toBe(201);
    const un = await fx.db.alert.findMany({ where: { kind: 'face_uncertain' } });
    expect(un).toHaveLength(1);
    expect(un[0]).toMatchObject({ level: 2, actual: 2 });
    // Duyệt giữ lượt chấm, ghi người duyệt.
    await send('post', `/attendance/events/${g2.body.id}/face-review`, { decision: 'approved' }).then((r) =>
      expect(r.status).toBe(200),
    );
    expect(await fx.db.faceReview.count({ where: { eventId: g2.body.id, decision: 'approved' } })).toBe(1);
    expect(await fx.db.attendanceEvent.count({ where: { kind: 'void', voidsEventId: g2.body.id } })).toBe(0);
    // Báo cáo method-rate có tỉ lệ mặt có cờ.
    const hr = (
      await request(app.getHttpServer()).post('/auth/login').send({ username: 'hrhead', password: PASSWORD })
    ).body.accessToken as string;
    const rate = (
      await request(app.getHttpServer())
        .get('/report-tables/method-rate?from=2026-12-01&to=2026-12-31')
        .set('Authorization', `Bearer ${hr}`)
    ).body;
    expect(rate.rows[0]).toMatchObject({ face: 1, faceFlagged: 1, faceMismatch: 0, faceFlaggedPct: 100 });

    // Chính sách `block`: mặt không khớp bị từ chối, không ghi lượt chấm.
    await fx.db.setting.upsert({
      where: { key: 'face.policy' },
      create: { key: 'face.policy', value: { mismatch: 'block' } },
      update: { value: { mismatch: 'block' } },
    });
    const before = await fx.db.attendanceEvent.count();
    const blocked = await punch(img(5), 'in');
    expect(blocked.status).toBe(422);
    expect(blocked.body.code).toBe('face_rejected');
    expect(await fx.db.attendanceEvent.count()).toBe(before);
    await fx.db.setting.delete({ where: { key: 'face.policy' } });
  });

  it('ra sớm: bị từ chối khi chưa tới khung ra, nhận khi cán bộ xác nhận (earlyOut) và gắn cờ', async () => {
    const photoKey = (await send('post', '/uploads/attendance-photo', img(1, 4))).body.photoKey as string;
    const body = (key: string, extra: object = {}) => ({
      idempotencyKey: `early-${key}-xxxxxxxx`,
      method: 'face',
      kind: 'out',
      siteId: id('s1'),
      employeeId: id('e1'),
      photoKey,
      lat: 10.78,
      lng: 106.7,
      gpsAccuracyM: 10,
      ...extra,
    });
    const no = await send('post', '/attendance/events', body('a'));
    expect(no.status).toBe(422);
    expect(no.body.code).toBe('out_of_window');
    const ok = await send('post', '/attendance/events', body('b', { earlyOut: true }));
    expect(ok.status).toBe(201);
    expect(ok.body.flags.list).toContain('early_out');
  });

  it('tắt / bật / xóa; người ngoài phạm vi bị 404; không vượt 5 ảnh', async () => {
    await send('post', `${base()}/${id('e1')}/enabled`, { enabled: false }).then((r) =>
      expect(r.status).toBe(200),
    );
    expect((await send('get', `${base()}/${id('e1')}`)).body.status).toBe('disabled');
    expect((await send('post', `${base()}/${id('e1')}/test`, img(1))).body.enrolled).toBe(false);
    await send('post', `${base()}/${id('e1')}/enabled`, { enabled: true }).then((r) =>
      expect(r.status).toBe(200),
    );
    for (let i = 0; i < 4; i++)
      await send('post', `${base()}/${id('e1')}`, img(1, i)).then((r) => expect(r.status).toBe(201));
    await send('post', `${base()}/${id('e1')}`, img(1)).then((r) => expect(r.body.code).toBe('face_max'));
    await send('post', `${base()}/${id('e3')}`, img(3)).then((r) => expect(r.status).toBe(404));
    await send('delete', `${base()}/${id('e1')}`).then((r) => expect(r.body.count).toBe(0));
    expect((await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') } })).faceStatus).toBe('none');
    await send('post', `${base()}/${id('e1')}/enabled`, { enabled: true }).then((r) =>
      expect(r.body.code).toBe('face_none'),
    );
  });
});
