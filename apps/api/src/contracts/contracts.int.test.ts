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

describe.skipIf(!hasDb)('contracts (real DB)', () => {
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
  const patch = async (u: string, url: string, body: object) =>
    http()
      .patch(url)
      .set(await auth(u))
      .send(body);
  const del = async (u: string, url: string) =>
    http()
      .delete(url)
      .set(await auth(u));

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
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  const line = (siteKey: string, quantity: number, unitPrice: number, extra: object = {}) => ({
    siteId: id(siteKey),
    positionName: 'Cổng chính',
    serviceTypeId: id('t24'),
    quantity,
    unitPrice,
    ...extra,
  });

  it('renaming a catalogue position renames draft contract lines only', async () => {
    const t = await post('hr1', '/service-types', { code: 'RN', name: 'Tên cũ', hoursPerDay: 12 });
    const make = async (number: string, status: 'draft' | 'active') => {
      const c = await post('hr1', '/contracts', {
        number,
        customerId: id('acb'),
        orgUnitId: id('cn1'),
        status,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        lines: [
          line('s1', 1, 1_000_000, { serviceTypeId: t.body.id, positionName: 'Tên cũ' }),
          line('s1', 1, 1_000_000, { serviceTypeId: t.body.id, positionName: 'Tên riêng' }),
        ],
      });
      expect(c.status).toBe(201);
      return c.body.id as string;
    };
    const draft = await make('HD-RN-1', 'draft');
    const active = await make('HD-RN-2', 'active');
    expect((await patch('hr1', `/service-types/${t.body.id}`, { name: 'Tên mới' })).status).toBe(200);
    const names = async (cid: string) =>
      (await get('hr1', `/contracts/${cid}`)).body.lines
        .map((l: { positionName: string }) => l.positionName)
        .sort();
    expect(await names(draft)).toEqual(['Tên mới', 'Tên riêng']);
    expect(await names(active)).toEqual(['Tên cũ', 'Tên riêng']);
  });

  it('creates a contract with an amendment history and values it per day', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-001/2026',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      vatPercent: 8,
      lines: [line('s1', 2, 10_000_000)],
    });
    expect(c.status).toBe(201);
    const cid = c.body.id as string;
    expect(c.body.value.monthlyExVat).toBe(20_000_000);
    const original = c.body.lines[0].id as string;

    // Phụ lục 1: đổi giá từ 01/04 (thay dòng gốc)
    const a1 = await post('hr1', `/contracts/${cid}/amendments`, {
      number: 'PL-01',
      kind: 'change_price',
      effectiveFrom: '2026-04-01',
      closeLineIds: [original],
      newLines: [line('s1', 2, 11_000_000)],
    });
    expect(a1.status).toBe(201);
    // Phụ lục 2: thêm mục tiêu s2 từ 01/07
    const a2 = await post('hr1', `/contracts/${cid}/amendments`, {
      number: 'PL-02',
      kind: 'add_site',
      effectiveFrom: '2026-07-01',
      newLines: [line('s2', 1, 8_000_000)],
    });
    expect(a2.status).toBe(201);

    const at = async (d: string) => (await get('hr1', `/contracts/${cid}?asOf=${d}`)).body.value.monthlyExVat;
    expect(await at('2026-03-31')).toBe(20_000_000);
    expect(await at('2026-04-01')).toBe(22_000_000);
    expect(await at('2026-07-01')).toBe(30_000_000);
    const d = (await get('hr1', `/contracts/${cid}?asOf=2026-07-01`)).body;
    expect(d.value).toMatchObject({ monthlyVat: 2_400_000, monthlyTotal: 32_400_000, quantity: 3 });
    expect(d.amendments).toHaveLength(2);
    // dòng gốc không bị ghi đè: vẫn giữ đơn giá cũ, chỉ đóng từ 01/04
    const orig = d.lines.find((l: { id: string }) => l.id === original);
    expect(orig).toMatchObject({ unitPrice: 10_000_000, closedFrom: '2026-04-01' });

    // Gia hạn đến hết 2027: giá trị sau 31/12/2026 vẫn tính
    const ext = await post('hr1', `/contracts/${cid}/amendments`, {
      number: 'PL-03',
      kind: 'extend',
      effectiveFrom: '2026-12-01',
      newEndDate: '2027-12-31',
    });
    expect(ext.status).toBe(201);
    expect(await at('2027-06-01')).toBe(30_000_000);
    expect(ext.body.contract.endDate).toBe('2027-12-31');
    expect(
      await fx.db.auditLog.count({ where: { action: 'contract.amendment.create', entityId: cid } }),
    ).toBe(3);
  });

  it('checks scope, permissions and links', async () => {
    const c = await post('hr1', '/contracts', {
      number: 'HD-SCOPE',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(c.status).toBe(201);
    // chi nhánh khác không thấy; cán bộ nghiệp vụ không có quyền; kế toán chỉ đọc
    expect((await get('hrhead', `/contracts/${c.body.id}`)).status).toBe(200); // cha của cn1
    expect((await get('sc4', `/contracts/${c.body.id}`)).status).toBe(403);
    expect((await get('off1', `/contracts`)).status).toBe(403);
    expect((await get('acct', `/contracts/${c.body.id}`)).status).toBe(200);
    expect((await patch('acct', `/contracts/${c.body.id}`, { note: 'x' })).status).toBe(403);
    // hr1 (cn1) không tạo cho chi nhánh ngoài phạm vi
    const out = await post('hr1', '/contracts', {
      number: 'HD-OUT',
      customerId: id('acb'),
      orgUnitId: id('cn3'),
      startDate: '2026-01-01',
      endDate: '2026-12-31',
    });
    expect(out.status).toBe(400);
    // mục tiêu của khách khác bị từ chối
    const bad = await post('hr1', `/contracts/${c.body.id}/lines`, line('s4', 1, 1_000_000));
    expect(bad.status).toBe(400);
    // mục tiêu ngoài phạm vi (s3 ở cn2) bị từ chối
    expect((await post('hr1', `/contracts/${c.body.id}/lines`, line('s3', 1, 1_000_000))).status).toBe(400);
    // số hợp đồng trùng
    expect(
      (
        await post('hr1', '/contracts', {
          number: 'HD-SCOPE',
          customerId: id('acb'),
          orgUnitId: id('cn1'),
          startDate: '2026-01-01',
          endDate: '2026-12-31',
        })
      ).status,
    ).toBe(409);
    // hiệu lực cần dòng; xóa nháp được
    expect((await patch('hr1', `/contracts/${c.body.id}`, { status: 'active' })).status).toBe(400);
    expect((await del('hr1', `/contracts/${c.body.id}`)).status).toBe(204);
  });

  it('lists with display status and expiring filter', async () => {
    const soon = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
    const far = new Date(Date.now() + 400 * 86_400_000).toISOString().slice(0, 10);
    for (const [number, end] of [
      ['HD-SOON', soon],
      ['HD-FAR', far],
    ] as const) {
      const r = await post('hr1', '/contracts', {
        number,
        customerId: id('acb'),
        orgUnitId: id('cn1'),
        status: 'active',
        startDate: '2026-01-01',
        endDate: end,
        lines: [line('s1', 1, 5_000_000)],
      });
      expect(r.status).toBe(201);
    }
    const r = await get('hr1', '/contracts?status=expiring');
    expect(r.status).toBe(200);
    const numbers = r.body.items.map((i: { number: string }) => i.number);
    expect(numbers).toContain('HD-SOON');
    expect(numbers).not.toContain('HD-FAR');
    expect(r.body.items[0].displayStatus).toBe('expiring');
  });

  it('rejects an amendment that breaks the rules', async () => {
    const c = (
      await post('hr1', '/contracts', {
        number: 'HD-AMD',
        customerId: id('acb'),
        orgUnitId: id('cn1'),
        status: 'active',
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        lines: [line('s1', 1, 5_000_000)],
      })
    ).body;
    const r = await post('hr1', `/contracts/${c.id}/amendments`, {
      number: 'PL-X',
      kind: 'extend',
      effectiveFrom: '2026-12-01',
      newEndDate: '2026-06-30',
    });
    expect(r.status).toBe(400);
    // đã có phụ lục thì không sửa ngày trực tiếp
    await post('hr1', `/contracts/${c.id}/amendments`, {
      number: 'PL-1',
      kind: 'extend',
      effectiveFrom: '2026-12-01',
      newEndDate: '2027-06-30',
    }).then((x) => expect(x.status).toBe(201));
    expect((await patch('hr1', `/contracts/${c.id}`, { endDate: '2028-01-01' })).status).toBe(409);
    // dòng của hợp đồng đã hiệu lực chỉ đổi bằng phụ lục
    expect((await post('hr1', `/contracts/${c.id}/lines`, line('s2', 1, 1))).status).toBe(409);
  });

  it('assigns a site to a customer branch and blocks deleting a customer with contracts', async () => {
    expect((await patch('hr1', `/sites/${id('s1')}`, { customerBranchId: id('acbHs') })).status).toBe(200);
    expect((await patch('admin', `/sites/${id('s4')}`, { customerBranchId: id('acbHs') })).status).toBe(400);
    const del1 = await del('admin', `/customers/${id('acb')}`);
    expect(del1.status).toBe(409);
    const list = await get('hr1', `/customer-branches?customerId=${id('acb')}`);
    expect(list.body[0]).toMatchObject({ code: 'ACB-HS', _count: { sites: 1 } });
  });
});
