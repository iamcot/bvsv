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

describe.skipIf(!hasDb)('delete any customer-tree node + remove site from contract (real DB)', () => {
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
  const del = async (u: string, url: string) =>
    http()
      .delete(url)
      .set(await auth(u));

  let st: string;
  let seq = 0;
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
    st = (await fx.db.serviceType.create({ data: { code: 'DEL24', name: 'Del 24/24', hoursPerDay: 24 } })).id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  /** Nhóm > khách > chi nhánh > 2 mục tiêu (1 ở chi nhánh, 1 lẻ), mỗi mục tiêu có vị trí gác. */
  async function mkTree() {
    const n = ++seq;
    const db = fx.db;
    const group = await db.customerGroup.create({ data: { name: `Nhóm xóa ${n}` } });
    const customer = await db.customer.create({
      data: { code: `DEL-C${n}`, name: `Khách xóa ${n}`, groupId: group.id },
    });
    const branch = await db.customerBranch.create({
      data: { customerId: customer.id, code: `DEL-B${n}`, name: `PGD xóa ${n}` },
    });
    const mk = async (code: string, customerBranchId: string | null) => {
      const s = await db.site.create({
        data: { code, name: `MT ${code}`, customerId: customer.id, orgUnitId: id('cn1'), customerBranchId },
      });
      await db.post.create({ data: { siteId: s.id, name: 'Cổng' } });
      return s;
    };
    const s1 = await mk(`DEL-S${n}A`, branch.id);
    const s2 = await mk(`DEL-S${n}B`, null);
    return { group, customer, branch, s1, s2, n };
  }
  async function mkContract(n: number, customerId: string, branchId: string | null, siteIds: string[]) {
    return fx.db.contract.create({
      data: {
        number: `DEL-HD-${n}`,
        customerId,
        customerBranchId: branchId,
        orgUnitId: id('cn1'),
        status: 'active',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
        lines: {
          create: siteIds.map((siteId) => ({
            siteId,
            positionName: 'Bảo vệ',
            serviceTypeId: st,
            quantity: 1,
            unitPrice: 1000,
            fromDate: new Date('2026-01-01'),
          })),
        },
      },
      include: { lines: true },
    });
  }

  it('only admin may preview or delete nodes', async () => {
    const t = await mkTree();
    expect((await get('hr1', `/customer-tree/site/${t.s1.id}/delete-preview`)).status).toBe(403);
    expect(
      (await post('hr1', `/customer-tree/customer/${t.customer.id}/delete`, { confirm: 'x' })).status,
    ).toBe(403);
  });

  it('linked contract blocks every level and lists the contracts; nothing is deleted', async () => {
    const t = await mkTree();
    const c = await mkContract(t.n, t.customer.id, t.branch.id, [t.s1.id]);
    for (const [kind, nodeId] of [
      ['site', t.s1.id],
      ['branch', t.branch.id],
      ['customer', t.customer.id],
      ['group', t.group.id],
    ] as const) {
      const pv = await get('admin', `/customer-tree/${kind}/${nodeId}/delete-preview`);
      expect(pv.status).toBe(200);
      expect(pv.body.canDelete).toBe(false);
      expect(pv.body.contracts.map((x: { id: string }) => x.id)).toContain(c.id);
      const r = await post('admin', `/customer-tree/${kind}/${nodeId}/delete`, {
        confirm: pv.body.confirmText,
      });
      expect(r.status).toBe(409);
      expect(r.body.code).toBe('has_contracts');
    }
    expect(await fx.db.site.count({ where: { id: t.s1.id } })).toBe(1);
    // site s2 has no line: its own preview is clean even though a sibling is linked
    expect((await get('admin', `/customer-tree/site/${t.s2.id}/delete-preview`)).body.canDelete).toBe(true);
  });

  it('a customer-level contract without lines also blocks the customer and group, not the sites', async () => {
    const t = await mkTree();
    await mkContract(t.n + 1000, t.customer.id, null, []);
    expect(
      (await get('admin', `/customer-tree/customer/${t.customer.id}/delete-preview`)).body.canDelete,
    ).toBe(false);
    expect((await get('admin', `/customer-tree/site/${t.s2.id}/delete-preview`)).body.canDelete).toBe(true);
  });

  it('refuses when attendance exists, names the blocker; nothing deleted', async () => {
    const t = await mkTree();
    await fx.db.attendanceEvent.create({
      data: {
        employeeId: id('e1'),
        siteId: t.s1.id,
        kind: 'in',
        method: 'manual',
        serverAt: new Date('2026-12-10T00:05:00Z'),
        actorUserId: id('u_off1'),
        idempotencyKey: `del-tree-evt-${t.n}`,
      },
    });
    const pv = await get('admin', `/customer-tree/group/${t.group.id}/delete-preview`);
    expect(pv.body.canDelete).toBe(false);
    expect(pv.body.blockers.join(' ')).toContain('Lượt chấm công');
    const r = await post('admin', `/customer-tree/group/${t.group.id}/delete`, { confirm: t.group.name });
    expect(r.status).toBe(409);
    expect(await fx.db.customer.count({ where: { id: t.customer.id } })).toBe(1);
  });

  it('deletes a whole group subtree in one go after retyping the name; audited', async () => {
    const t = await mkTree();
    const pv = await get('admin', `/customer-tree/group/${t.group.id}/delete-preview`);
    expect(pv.body).toMatchObject({
      canDelete: true,
      confirmText: t.group.name,
      nodes: { groups: 1, customers: 1, branches: 1, sites: 2 },
    });
    expect(pv.body.items.map((i: { label: string }) => i.label)).toContain('Vị trí gác');
    expect(
      (await post('admin', `/customer-tree/group/${t.group.id}/delete`, { confirm: 'sai' })).status,
    ).toBe(409);
    expect(await fx.db.site.count({ where: { id: t.s1.id } })).toBe(1);
    const ok = await post('admin', `/customer-tree/group/${t.group.id}/delete`, {
      confirm: t.group.name.toLowerCase(),
    });
    expect(ok.status).toBe(200);
    expect(await fx.db.customerGroup.count({ where: { id: t.group.id } })).toBe(0);
    expect(await fx.db.customer.count({ where: { id: t.customer.id } })).toBe(0);
    expect(await fx.db.customerBranch.count({ where: { id: t.branch.id } })).toBe(0);
    expect(await fx.db.site.count({ where: { customerId: t.customer.id } })).toBe(0);
    expect(await fx.db.post.count({ where: { siteId: { in: [t.s1.id, t.s2.id] } } })).toBe(0);
    expect(
      await fx.db.auditLog.count({
        where: { action: 'customer_tree.force_delete.group', entityId: t.group.id },
      }),
    ).toBe(1);
  });

  it('deletes a customer, a branch (with its sites only) and a site by code', async () => {
    const t = await mkTree();
    const b = await post('admin', `/customer-tree/branch/${t.branch.id}/delete`, { confirm: t.branch.code });
    expect(b.status).toBe(200);
    expect(await fx.db.site.count({ where: { id: t.s1.id } })).toBe(0);
    expect(await fx.db.site.count({ where: { id: t.s2.id } })).toBe(1); // mục tiêu lẻ ở lại
    const s = await post('admin', `/customer-tree/site/${t.s2.id}/delete`, { confirm: t.s2.code });
    expect(s.status).toBe(200);
    const c = await post('admin', `/customer-tree/customer/${t.customer.id}/delete`, {
      confirm: t.customer.code,
    });
    expect(c.status).toBe(200);
    expect(await fx.db.customer.count({ where: { id: t.customer.id } })).toBe(0);
    expect(await fx.db.customerGroup.count({ where: { id: t.group.id } })).toBe(1); // nhóm ở lại
  });

  it('removing a site from a contract clears its lines and requirements, then the node deletes normally', async () => {
    const t = await mkTree();
    const c = await mkContract(t.n + 2000, t.customer.id, t.branch.id, [t.s1.id, t.s2.id]);
    const shift = await fx.db.shiftTemplate.upsert({
      where: { code: 'DS' },
      update: {},
      create: {
        code: 'DS',
        name: 'DS',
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
    const post1 = await fx.db.post.findFirstOrThrow({ where: { siteId: t.s1.id } });
    const line1 = c.lines.find((l) => l.siteId === t.s1.id)!;
    await fx.db.contractLine.update({ where: { id: line1.id }, data: { postId: post1.id } });
    await fx.db.postRequirement.create({
      data: {
        postId: post1.id,
        shiftTemplateId: shift.id,
        weekdays: [1],
        headcount: 1,
        fromDate: new Date('2026-01-01'),
        contractLineId: line1.id,
      },
    });
    const url = `/contracts/${c.id}/sites/${t.s1.id}`;
    expect((await get('hr1', `${url}/remove-preview`)).status).toBe(403);
    expect((await del('hr1', url)).status).toBe(403);
    const pv = await get('admin', `${url}/remove-preview`);
    expect(pv.body).toMatchObject({ lines: 1, requirements: 1, canRemove: true });
    expect((await del('admin', url)).status).toBe(200);
    expect(await fx.db.contractLine.count({ where: { contractId: c.id } })).toBe(1);
    expect(await fx.db.postRequirement.count({ where: { contractLineId: line1.id } })).toBe(0);
    expect(await fx.db.post.count({ where: { id: post1.id } })).toBe(0);
    expect(await fx.db.auditLog.count({ where: { action: 'contract.site.remove', entityId: c.id } })).toBe(1);
    // đã gỡ: không còn dòng để gỡ lần nữa
    expect((await del('admin', url)).status).toBe(409);
    // node s1 xóa được bình thường, s2 vẫn bị chặn
    expect((await get('admin', `/customer-tree/site/${t.s1.id}/delete-preview`)).body.canDelete).toBe(true);
    expect((await get('admin', `/customer-tree/site/${t.s2.id}/delete-preview`)).body.canDelete).toBe(false);
  });

  it('refuses removing a site from a terminated contract and from a site that has attendance', async () => {
    const t = await mkTree();
    const c = await mkContract(t.n + 3000, t.customer.id, t.branch.id, [t.s1.id]);
    await fx.db.contract.update({ where: { id: c.id }, data: { status: 'terminated' } });
    const r = await del('admin', `/contracts/${c.id}/sites/${t.s1.id}`);
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('thanh lý');
    expect(await fx.db.contractLine.count({ where: { contractId: c.id } })).toBe(1);
  });

  it('refuses removing a site that already has attendance (use the "Bớt mục tiêu" amendment)', async () => {
    const t = await mkTree();
    const c = await mkContract(t.n + 4000, t.customer.id, t.branch.id, [t.s1.id]);
    await fx.db.attendanceEvent.create({
      data: {
        employeeId: id('e1'),
        siteId: t.s1.id,
        kind: 'in',
        method: 'manual',
        serverAt: new Date('2026-12-10T00:05:00Z'),
        actorUserId: id('u_off1'),
        idempotencyKey: `del-contract-evt-${t.n}`,
      },
    });
    const r = await del('admin', `/contracts/${c.id}/sites/${t.s1.id}`);
    expect(r.status).toBe(409);
    expect(r.body.message).toContain('lượt chấm công');
  });
});
