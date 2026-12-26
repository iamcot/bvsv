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

describe.skipIf(!hasDb)('customer tree: groups, move, contracts follow sites (real DB)', () => {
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
  const post = async (u: string, url: string, body: object) =>
    request(app.getHttpServer())
      .post(url)
      .set(await auth(u))
      .send(body);
  const get = async (u: string, url: string) =>
    request(app.getHttpServer())
      .get(url)
      .set(await auth(u));

  let group: string;
  let bA: string;
  let bB: string;
  let siteX: string;
  let siteY: string;
  let contract: string;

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
    const db = fx.db;
    bA = (await db.customerBranch.create({ data: { customerId: id('acb'), code: 'PA', name: 'PGD A' } })).id;
    bB = (await db.customerBranch.create({ data: { customerId: id('vcb'), code: 'PB', name: 'PGD B' } })).id;
    const mk = async (code: string) =>
      (
        await db.site.create({
          data: {
            code,
            name: `Tree ${code}`,
            customerId: id('acb'),
            orgUnitId: id('cn1'),
            customerBranchId: bA,
          },
        })
      ).id;
    siteX = await mk('TX');
    siteY = await mk('TY');
    const st = await db.serviceType.create({ data: { code: 'TREE24', name: 'Tree 24/24', hoursPerDay: 24 } });
    const c = await db.contract.create({
      data: {
        number: 'TREE-HD-1',
        customerId: id('acb'),
        customerBranchId: bA,
        orgUnitId: id('cn1'),
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
        lines: {
          create: [siteX, siteY].map((siteId) => ({
            siteId,
            positionName: 'Bảo vệ',
            serviceTypeId: st.id,
            quantity: 1,
            unitPrice: 1000,
            fromDate: new Date('2026-01-01'),
          })),
        },
      },
    });
    contract = c.id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('creates a group and puts a customer in it; tree shows group > customer > branch > site', async () => {
    const g = await post('admin', '/customer-groups', { name: 'Nhóm thử' });
    expect(g.status).toBe(201);
    group = g.body.id;
    expect((await post('admin', '/customer-groups', { name: 'Nhóm thử' })).status).toBe(409);
    const mv = await post('admin', '/customer-tree/move', { kind: 'customer', ids: [id('acb')], to: group });
    expect(mv.status).toBe(201);
    const tree = (await get('admin', '/customer-tree')).body as {
      id: string | null;
      customers: { id: string; branches: { id: string; sites: { id: string }[] }[] }[];
    }[];
    const gr = tree.find((x) => x.id === group)!;
    const acb = gr.customers.find((c) => c.id === id('acb'))!;
    expect(
      acb.branches
        .find((b) => b.id === bA)!
        .sites.map((s) => s.id)
        .sort(),
    ).toEqual([siteX, siteY].sort());
  });

  it('lists customers, branches and sites by code, not by name', async () => {
    const db = fx.db;
    const c = await db.customer.create({ data: { code: 'SORT1', name: 'Sort khách' } });
    const branch = (code: string, name: string) =>
      db.customerBranch.create({ data: { customerId: c.id, code, name } });
    const b = await branch('CN2', 'An');
    await branch('CN10', 'Ba');
    for (const [code, name] of [
      ['SR-10', 'An'],
      ['SR-2', 'Ba'],
      ['SR-1', 'Trụ sở'],
    ] as const)
      await db.site.create({
        data: { code, name, customerId: c.id, orgUnitId: id('cn1'), customerBranchId: b.id },
      });
    const tree = (await get('admin', '/customer-tree')).body as {
      customers: { id: string; code: string; branches: { code: string; sites: { code: string }[] }[] }[];
    }[];
    for (const g of tree) {
      const codes = g.customers.map((x) => x.code);
      expect(codes).toEqual([...codes].sort((x, y) => x.localeCompare(y, 'vi', { numeric: true })));
    }
    const row = tree.flatMap((g) => g.customers).find((x) => x.id === c.id)!;
    expect(row.branches.map((x) => x.code)).toEqual(['CN2', 'CN10']);
    expect(row.branches[0]!.sites.map((x) => x.code)).toEqual(['SR-1', 'SR-2', 'SR-10']);
  });

  it('shows the staffing headcount on the site, not the contract quantity', async () => {
    const guards = async () => {
      const tree = (await get('admin', '/customer-tree')).body as {
        customers: { branches: { sites: { id: string; plannedGuards: number }[] }[] }[];
      }[];
      const sites = tree.flatMap((g) => g.customers.flatMap((c) => c.branches.flatMap((b) => b.sites)));
      return sites.find((s) => s.id === siteX)!.plannedGuards;
    };
    const db = fx.db;
    await db.contract.update({ where: { id: contract }, data: { status: 'active' } });
    expect(await guards()).toBe(1); // chưa khai định biên: theo hợp đồng
    const p = await db.post.create({ data: { siteId: siteX, name: 'Cổng định biên' } });
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'TREE-S',
        name: 'Ca ngày',
        startTime: '06:00',
        endTime: '18:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '05:00',
        checkinTo: '07:00',
        checkoutFrom: '18:00',
        checkoutTo: '20:00',
      },
    });
    for (let i = 0; i < 3; i++)
      await db.postRequirement.create({
        data: {
          postId: p.id,
          shiftTemplateId: shift.id,
          weekdays: [1, 2, 3, 4, 5, 6, 7],
          headcount: 1,
          fromDate: new Date('2026-01-01'),
        },
      });
    expect(await guards()).toBe(3);
    await db.postRequirement.deleteMany({ where: { postId: p.id } });
    await db.post.delete({ where: { id: p.id } });
    await db.contract.update({ where: { id: contract }, data: { status: 'draft' } });
  });

  it('refuses a group delete while it has customers', async () => {
    const r = await request(app.getHttpServer())
      .delete(`/customer-groups/${group}`)
      .set(await auth('admin'));
    expect(r.status).toBe(409);
  });

  it('blocks moving only one site of a contract to another customer, names the contract', async () => {
    const r = await post('admin', '/customer-tree/move', { kind: 'site', ids: [siteX], to: bB });
    expect(r.status).toBe(409);
    expect(JSON.stringify(r.body)).toContain('TREE-HD-1');
    expect(await fx.db.site.count({ where: { id: siteX, customerId: id('acb') } })).toBe(1);
  });

  it('moves all sites of the contract together: the contract follows; only admin may cross customers', async () => {
    expect(
      (await post('hr1', '/customer-tree/move', { kind: 'site', ids: [siteX, siteY], to: bB })).status,
    ).toBe(403);
    const r = await post('admin', '/customer-tree/move', { kind: 'site', ids: [siteX, siteY], to: bB });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ moved: 2, contractsMoved: 1 });
    const c = await fx.db.contract.findUniqueOrThrow({ where: { id: contract } });
    expect(c).toMatchObject({ customerId: id('vcb'), customerBranchId: bB });
    expect(
      await fx.db.site.count({
        where: { id: { in: [siteX, siteY] }, customerId: id('vcb'), customerBranchId: bB },
      }),
    ).toBe(2);
    expect(await fx.db.auditLog.count({ where: { action: 'customer_tree.move' } })).toBeGreaterThanOrEqual(2);
  });

  it('moves a branch with its sites and contracts to another customer; code clash is refused', async () => {
    const r = await post('admin', '/customer-tree/move', { kind: 'branch', ids: [bB], to: id('acb') });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ moved: 1, contractsMoved: 1 });
    const c = await fx.db.contract.findUniqueOrThrow({ where: { id: contract } });
    expect(c.customerId).toBe(id('acb'));
    const clash = await fx.db.customerBranch.create({
      data: { customerId: id('vcb'), code: 'PB', name: 'PGD B2' },
    });
    const r2 = await post('admin', '/customer-tree/move', { kind: 'branch', ids: [clash.id], to: id('acb') });
    expect(r2.status).toBe(409);
  });
});
