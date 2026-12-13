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

describe.skipIf(!hasDb)('contract → định biên (real DB)', () => {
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
  const http = () => request(app.getHttpServer());
  const get = async (u: string, url: string) =>
    http()
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object) =>
    http()
      .post(url)
      .set(await auth(u))
      .send(body);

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
    const t = await post('hr1', '/service-types', { code: '24H', name: 'Bảo vệ 24/24', hoursPerDay: 24 });
    expect(t.status).toBe(201);
    fx.ids.t24 = t.body.id;
    const b = await post('hr1', '/customer-branches', {
      customerId: id('acb'),
      code: 'ACB-HS',
      name: 'Hội sở ACB',
      kind: 'head_office',
    });
    expect(b.status).toBe(201);
    fx.ids.acbHs = b.body.id;
    const sh = await fx.db.shiftTemplate.create({
      data: {
        code: 'CR-DAY',
        name: 'Ca ngày CR',
        startTime: '06:00',
        endTime: '18:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '05:30',
        checkinTo: '06:30',
        checkoutFrom: '17:30',
        checkoutTo: '18:30',
      },
    });
    fx.ids.shift = sh.id;
    fx.ids.post = (await fx.db.post.create({ data: { siteId: id('s1'), name: 'Cổng CR' } })).id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  const line = (quantity: number, unitPrice: number, extra: object = {}) => ({
    siteId: id('s1'),
    postId: id('post'),
    shiftTemplateId: id('shift'),
    positionName: 'Cổng CR',
    serviceTypeId: id('t24'),
    quantity,
    unitPrice,
    ...extra,
  });
  const reqs = () =>
    fx.db.postRequirement.findMany({ where: { postId: id('post') }, orderBy: { fromDate: 'asc' } });

  it('creates and links guard posts from contract lines but never generates staffing', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [line(2, 10_000_000), { ...line(1, 5_000_000), postId: null, positionName: 'Chưa có vị trí' }],
    });
    expect(c.status).toBe(201);
    // Dòng chưa có vị trí gác: tự tạo vị trí theo tên; hợp đồng không chọn ca và không sinh định biên.
    expect(c.body.requirementSync).toMatchObject({ created: 0, postsCreated: 1, updated: 1 });
    expect(c.body.requirementSync.skipped).toHaveLength(0);
    expect(await reqs()).toHaveLength(0);
    const created = await fx.db.post.findFirst({ where: { siteId: id('s1'), name: 'Chưa có vị trí' } });
    expect(created).not.toBeNull();

    // đồng bộ lại không tạo thêm gì
    const again = await post('hr1', `/contracts/${c.body.id}/sync-requirements`, {});
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({ created: 0, updated: 0 });
    expect(again.body.postsCreated).toBeUndefined();
    expect(await fx.db.post.count({ where: { siteId: id('s1'), name: 'Chưa có vị trí' } })).toBe(1);
    expect(await reqs()).toHaveLength(0);
  });

  it('links a new staffing row to the single active contract line and clamps it to the validity period', async () => {
    const res = await post('admin', `/posts/${id('post')}/requirements`, {
      shiftTemplateId: id('shift'),
      weekdays: [1, 2, 3, 4, 5],
      headcount: 2,
      fromDate: '2025-06-01',
    });
    expect(res.status).toBe(201);
    expect(res.body.fromDate).toBe('2026-01-01');
    expect(res.body.toDate).toBe('2026-12-31');
    expect(res.body.contractLineId).toBeTruthy();
    await fx.db.postRequirement.deleteMany({ where: { postId: id('post') } });
  });

  it('lists the contract quantity of a post only as a hint', async () => {
    const res = await get('hr1', `/sites/${id('s1')}/posts`);
    expect(res.status).toBe(200);
    const p = res.body.find((x: { id: string }) => x.id === id('post'));
    expect(p.contractQuantity).toBeGreaterThanOrEqual(2);
  });

  it('lets only an admin edit an active contract line, and never its price', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-3',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [line(2, 10_000_000)],
    });
    expect(c.status).toBe(201);
    const lineId = c.body.lines[0].id as string;
    const url = `/contracts/${c.body.id}/lines/${lineId}`;
    const patchAs = async (u: string, body: object) =>
      http()
        .patch(url)
        .set(await auth(u))
        .send(body);
    expect((await patchAs('hr1', { quantity: 5 })).status).toBe(409);
    expect((await patchAs('admin', { unitPrice: 9_000_000 })).status).toBe(409);
    const ok = await patchAs('admin', { quantity: 5, positionName: 'Cổng CR mới' });
    expect(ok.status).toBe(200);
    const row = await fx.db.contractLine.findUniqueOrThrow({ where: { id: lineId } });
    expect(row.quantity).toBe(5);
    expect(Number(row.unitPrice.toString())).toBe(10_000_000);
    // đổi tên vị trí: vị trí gác theo tên mới được tạo và gắn lại
    const post2 = await fx.db.post.findFirst({ where: { siteId: id('s1'), name: 'Cổng CR mới' } });
    expect(post2?.id).toBe(row.postId);
  });

  it('shows contract positions in the site automatically, without pressing sync (Tan Thanh case)', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-AUTO',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [{ ...line(2, 20_460_000), postId: null, positionName: 'PGD Tân Thành 24/24' }],
    });
    expect(c.status).toBe(201);
    // mô phỏng dòng cũ chưa gắn vị trí
    await fx.db.contractLine.updateMany({ where: { contractId: c.body.id }, data: { postId: null } });
    const res = await get('hr1', `/sites/${id('s1')}/posts`);
    expect(res.status).toBe(200);
    const p = res.body.find((x: { name: string }) => x.name === 'PGD Tân Thành 24/24');
    expect(p).toBeTruthy();
    expect(p.contractQuantity).toBe(2);
    expect(p.contractHours).toBeGreaterThan(0);
  });

  it('re-links a line whose post belongs to another site', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-XSITE',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [{ ...line(2, 1_000_000), siteId: id('s2'), postId: null, positionName: 'Cổng chéo' }],
    });
    expect(c.status).toBe(201);
    const wrong = await fx.db.post.create({ data: { siteId: id('s1'), name: 'Vị trí site khác' } });
    await fx.db.contractLine.updateMany({ where: { contractId: c.body.id }, data: { postId: wrong.id } });
    const res = await get('hr1', `/sites/${id('s2')}/posts`);
    expect(res.status).toBe(200);
    const p = res.body.find((x: { name: string }) => x.name === 'Cổng chéo');
    expect(p?.contractQuantity).toBe(2);
  });

  it('moves a line to another site and re-links its position there', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-MOVE',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [{ ...line(1, 1_000_000), postId: null, positionName: 'Cổng di chuyển' }],
    });
    expect(c.status).toBe(201);
    const lineId = c.body.lines[0].id as string;
    const res = await http()
      .patch(`/contracts/${c.body.id}/lines/${lineId}`)
      .set(await auth('admin'))
      .send({ siteId: id('s2') });
    expect(res.status).toBe(200);
    const row = await fx.db.contractLine.findUniqueOrThrow({ where: { id: lineId } });
    const p = await fx.db.post.findUniqueOrThrow({ where: { id: row.postId! } });
    expect(row.siteId).toBe(id('s2'));
    expect(p.siteId).toBe(id('s2'));
  });

  it('lets only an admin change the service group of an active contract, and records it', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-CR-4',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      lines: [line(1, 1_000_000)],
    });
    expect(c.status).toBe(201);
    const grp = await fx.db.serviceType.create({
      data: { code: 'DVT-G', name: 'Nhóm thử', hoursPerDay: 8, kind: 'group' },
    });
    const patch = async (u: string, body: object) =>
      http()
        .patch(`/contracts/${c.body.id}`)
        .set(await auth(u))
        .send(body);
    expect((await patch('hr1', { serviceGroupId: grp.id })).status).toBe(403);
    expect((await patch('admin', { serviceGroupId: id('t24') })).status).toBe(400);
    expect((await patch('admin', { serviceGroupId: grp.id })).status).toBe(200);
    const row = await fx.db.contract.findUniqueOrThrow({ where: { id: c.body.id } });
    expect(row.serviceGroupId).toBe(grp.id);
    const log = await fx.db.auditLog.findFirst({
      where: { entity: 'contract', entityId: c.body.id, action: 'contract.update' },
    });
    expect(log).not.toBeNull();
  });
});
