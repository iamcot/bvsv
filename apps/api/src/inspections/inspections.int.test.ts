import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

describe.skipIf(!hasDb)('site inspections (real DB)', () => {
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
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object = {}) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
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

  it('scores, stores violations, tracks fix and verify', async () => {
    const crit = (await get('hr1', '/inspections/criteria')).body as { key: string }[];
    const items = crit.map((c, i) => ({
      criterionKey: c.key,
      passed: i === 0 ? false : i === 1 ? null : true,
    }));
    const up = await request(app.getHttpServer())
      .post('/inspections/photo')
      .set(await auth('hr1'))
      .set('Content-Type', 'image/png')
      .send(PNG);
    expect(up.status).toBe(201);
    const bad = await post('hr1', '/inspections', {
      siteId: id('s1'),
      inspectDate: '2026-12-10',
      items: [{ criterionKey: 'nope', passed: true }],
    });
    expect(bad.status).toBe(400);
    expect(
      (await post('hr1', '/inspections', { siteId: id('s3'), inspectDate: '2026-12-10', items })).status,
    ).toBe(404);
    const r = await post('hr1', '/inspections', {
      siteId: id('s1'),
      inspectDate: '2026-12-10',
      items,
      violations: [
        { description: 'Thiếu bộ đàm', severity: 'major', photoKey: up.body.photoKey, dueDate: '2026-12-11' },
      ],
    });
    expect(r.status).toBe(201);
    // đạt 100 - 20 (headcount) - 15 (uniform, n/a) = 65 trên 85 điểm áp dụng
    expect(r.body.score).toBeCloseTo(((85 - 20) / 85) * 100, 1);
    expect(r.body.violations).toHaveLength(1);
    const vid = r.body.violations[0].id as string;
    expect(r.body.violations[0].overdue).toBe(true);
    expect((await get('hr1', `/inspections/photo/${up.body.photoKey}`)).status).toBe(200);
    const other = await fx.db.siteInspection.create({
      data: {
        siteId: id('s3'),
        inspectDate: new Date('2026-12-10T00:00:00Z'),
        inspectorUserId: id('u_admin'),
        score: 80,
      },
    });
    expect((await get('sc4', `/inspections/${r.body.id}`)).status).toBe(403); // thiếu quyền reports.read
    expect((await get('hr1', `/inspections/${other.id}`)).status).toBe(404); // ngoài phạm vi
    expect((await post('admin', `/inspections/violations/${vid}/verify`)).status).toBe(409); // chưa báo khắc phục
    const fixed = await post('admin', `/inspections/violations/${vid}/fix`, { note: 'Đã cấp bổ sung' });
    expect(fixed.body.status).toBe('fixed');
    expect((await post('admin', `/inspections/violations/${vid}/verify`)).status).toBe(409); // người báo không tự xác nhận
    const ok = await post('hr1', `/inspections/violations/${vid}/verify`);
    expect(ok.body.status).toBe('verified');
    const list = await get('hr1', '/inspections?siteId=' + id('s1'));
    expect(list.body.items[0]).toMatchObject({ violationCount: 1, openViolations: 0 });
    expect((await get('hr1', '/inspections/violations?overdue=true')).body.total).toBe(0);
  });
});
