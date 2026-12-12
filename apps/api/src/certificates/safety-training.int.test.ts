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
  override now() {
    return new Date('2026-12-10T00:10:00Z');
  }
}

describe.skipIf(!hasDb)('standards overview (D9) and PCCC/CNCH training (D10) (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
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
  const call = async (m: 'get' | 'post' | 'put' | 'patch', u: string, url: string, body?: object) => {
    const server = request(app.getHttpServer());
    const r = server[m](url).set(await auth(u));
    return body ? r.send(body) : r;
  };
  let fireType = '';
  let bvType = '';

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    fireType = (
      await fx.db.certificateType.create({
        data: { code: 'pccc', name: 'Chứng chỉ PCCC', category: 'fire', validityMonths: 36 },
      })
    ).id;
    bvType = (await fx.db.certificateType.create({ data: { code: 'ccnv', name: 'CCNV bảo vệ' } })).id;
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(Clock)
      .useValue(new TestClock())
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

  type Item = { siteId: string; guards: number; unmetCount: number; chips: string[] };
  const row = (items: Item[], site: string) => items.find((i) => i.siteId === id(site));

  it('D9 overview: counts staff below the standard, lists reasons, filters and respects scope', async () => {
    // s1 có e1 (biên chế) và e5 (điều động đang hiệu lực); s2 chưa đặt tiêu chuẩn
    await call('put', 'hr1', `/sites/${id('s1')}/standards`, {
      minAge: 20,
      requiredCertTypeIds: [bvType],
      enforcement: 'block',
    }).then((r) => expect(r.status).toBe(200));
    const o1 = await call('get', 'hr1', '/sites/standards/overview');
    expect(o1.status).toBe(200);
    const s1 = row(o1.body.items, 's1')!;
    expect(s1).toMatchObject({ guards: 2, unmetCount: 2 });
    expect(s1.chips).toEqual(['Tuổi 20–…', 'CCNV bảo vệ']);
    expect(row(o1.body.items, 's2')).toMatchObject({ guards: 0, unmetCount: 0, chips: [] });
    expect(row(o1.body.items, 's3')).toBeUndefined(); // ngoài phạm vi của hr1
    expect(o1.body.totalUnmet).toBe(2);

    const only = await call('get', 'hr1', '/sites/standards/overview?onlyUnmet=1');
    expect(only.body.items.map((i: Item) => i.siteId)).toEqual([id('s1')]);
    const conf = await call('get', 'hr1', '/sites/standards/overview?configured=1');
    expect(conf.body.items).toHaveLength(1);

    // e1 đủ tuổi và có chứng chỉ → còn 1 người chưa đạt (e5)
    const p = await fx.db.employee.findUniqueOrThrow({ where: { id: id('e1') } });
    await fx.db.person.update({ where: { id: p.personId }, data: { dob: new Date('1990-01-01T00:00:00Z') } });
    await fx.db.employeeCertificate.create({ data: { employeeId: id('e1'), typeId: bvType } });
    const o2 = await call('get', 'hr1', '/sites/standards/overview');
    expect(row(o2.body.items, 's1')!.unmetCount).toBe(1);

    const unmet = await call('get', 'hr1', `/sites/${id('s1')}/standards/unmet`);
    expect(unmet.status).toBe(200);
    expect(unmet.body.enforcement).toBe('block');
    expect(unmet.body.items).toHaveLength(1);
    expect(unmet.body.items[0].employeeId).toBe(id('e5'));
    expect(unmet.body.items[0].unmet.map((u: { code: string }) => u.code).sort()).toEqual([
      'age',
      'certificate',
    ]);
    await call('get', 'hr1', `/sites/${id('s3')}/standards/unmet`).then((r) => expect(r.status).toBe(404));
  });

  it('D9 company default standard: stored as a suggestion only, needs sites.write', async () => {
    const empty = await call('get', 'hr1', '/sites/standards/default');
    expect(empty.body).toMatchObject({ configured: false, enforcement: 'warn', minAge: null });
    await call('put', 'off1', '/sites/standards/default', { minAge: 21 }).then((r) =>
      expect(r.status).toBe(403),
    );
    await call('put', 'hr1', '/sites/standards/default', { minAge: 40, maxAge: 30 }).then((r) =>
      expect(r.status).toBe(400),
    );
    const saved = await call('put', 'hr1', '/sites/standards/default', {
      minAge: 21,
      minHeightCm: 165,
      requiredCertTypeIds: [bvType],
    });
    expect(saved.body).toMatchObject({ configured: true, minAge: 21, requiredCertTypeIds: [bvType] });
    // không tự áp dụng cho mục tiêu nào
    const s2 = await call('get', 'hr1', `/sites/${id('s2')}/standards`);
    expect(s2.body.configured).toBe(false);
  });

  it('D10: minimum, coverage, due list and course pass → certificate raises coverage', async () => {
    await call('put', 'hr1', `/safety-training/sites/${id('s1')}/minimum`, { minimum: 2 }).then((r) =>
      expect(r.status).toBe(200),
    );
    await call('put', 'hr1', `/safety-training/sites/${id('s3')}/minimum`, { minimum: 1 }).then((r) =>
      expect(r.status).toBe(404),
    );
    await call('put', 'hr1', `/safety-training/sites/${id('s1')}/minimum`, { minimum: -1 }).then((r) =>
      expect(r.status).toBe(400),
    );
    const c0 = await call('get', 'hr1', '/safety-training/coverage');
    expect(c0.status).toBe(200);
    const cs = (items: { siteId: string }[]) => items.find((i) => i.siteId === id('s1'));
    expect(cs(c0.body.items)).toMatchObject({
      guards: 2,
      certified: 0,
      minimum: 2,
      missing: 2,
      status: 'short',
    });
    expect(c0.body.items.find((i: { siteId: string }) => i.siteId === id('s2')).status).toBe('none');
    expect(c0.body.shortSites).toBe(1);

    // e1 có PCCC còn hạn đến 31/12 → đếm 1, thiếu 1; chứng chỉ không thuộc nhóm fire không tính
    const cert = await fx.db.employeeCertificate.create({
      data: { employeeId: id('e1'), typeId: fireType, expiresOn: new Date('2026-12-31T00:00:00Z') },
    });
    const c1 = await call('get', 'hr1', '/safety-training/coverage?onlyShort=1');
    expect(cs(c1.body.items)).toMatchObject({ certified: 1, missing: 1, status: 'short' });

    // đến hạn: e1 trong 90 ngày; chưa có khóa sắp tới
    const d0 = await call('get', 'hr1', '/safety-training/due?withinDays=90');
    expect(d0.status).toBe(200);
    expect(d0.body.items.map((i: { employeeId: string }) => i.employeeId)).toEqual([id('e1')]);
    expect(d0.body.items[0]).toMatchObject({ typeName: 'Chứng chỉ PCCC', daysLeft: 21 });
    expect(d0.body.nextCourse).toBeNull();

    // lập khóa PCCC, ghi danh e5, ghi kết quả đạt → chứng chỉ sinh ra, độ phủ đủ
    const course = await call('post', 'hr1', '/training-courses', {
      title: 'Huấn luyện PCCC và CNCH đợt 1/2027',
      typeId: fireType,
      startsOn: '2027-01-15',
      endsOn: '2027-01-15',
    });
    expect(course.status).toBe(201);
    const other = await call('post', 'hr1', '/training-courses', {
      title: 'Nghiệp vụ bảo vệ',
      typeId: bvType,
      startsOn: '2027-01-10',
    });
    const list = await call('get', 'hr1', '/training-courses?category=fire');
    expect(list.body.items.map((c: { id: string }) => c.id)).toEqual([course.body.id]);
    expect(other.status).toBe(201);
    const d1 = await call('get', 'hr1', '/safety-training/due?withinDays=90');
    expect(d1.body.nextCourse).toMatchObject({ id: course.body.id, startsOn: '2027-01-15' });

    await call('post', 'hr1', `/training-courses/${course.body.id}/attendees`, {
      employeeIds: [id('e5')],
    }).then((r) => expect(r.status).toBeLessThan(300));
    await call('patch', 'hr1', `/training-courses/${course.body.id}/attendees/${id('e5')}`, {
      result: 'passed',
    }).then((r) => expect(r.status).toBe(200));
    const c2 = await call('get', 'hr1', '/safety-training/coverage');
    expect(cs(c2.body.items)).toMatchObject({ certified: 2, missing: 0, status: 'ok' });
    expect(c2.body.shortSites).toBe(0);

    // gia hạn e1 bằng chứng chỉ cùng loại hạn muộn → không còn trong danh sách đến hạn
    await fx.db.employeeCertificate.create({
      data: { employeeId: id('e1'), typeId: fireType, expiresOn: new Date('2029-12-31T00:00:00Z') },
    });
    const d2 = await call('get', 'hr1', '/safety-training/due?withinDays=90');
    expect(d2.body.items).toEqual([]);
    expect(cert.id).toBeTruthy();
  });
});
