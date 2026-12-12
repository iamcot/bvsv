import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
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

describe.skipIf(!hasDb)('contract Excel import (real DB)', () => {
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

  async function xlsxOf(rows: (string | number)[][]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Hợp đồng');
    ws.addRow(['h']);
    for (const r of rows) ws.addRow(r);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }
  const upload = async (u: string, buf: Buffer, commit: boolean) =>
    http()
      .post(`/contracts/import${commit ? '?commit=1' : ''}`)
      .set(await auth(u))
      .set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .send(buf);
  const row = (
    n: string,
    site: string,
    qty: number,
    price: number,
    extra: Partial<Record<number, string | number>> = {},
  ) => {
    const r: (string | number)[] = [
      n,
      'ACB',
      '',
      'cn1',
      '01/01/2026',
      '01/01/2026',
      '31/12/2026',
      8,
      site,
      'Cổng',
      '24H',
      '',
      qty,
      price,
    ];
    for (const [i, v] of Object.entries(extra)) r[Number(i)] = v as string | number;
    return r;
  };

  it('previews, then imports valid contracts and reports bad ones', async () => {
    const buf = await xlsxOf([
      row('HD-XL-1', 's1', 2, 10_000_000),
      row('HD-XL-1', 's2', 1, 8_000_000),
      row('HD-XL-BAD', 'nope', 1, 5_000_000),
    ]);
    const pre = await upload('hr1', buf, false);
    expect(pre.status).toBe(200);
    expect(pre.body.contracts).toEqual([
      expect.objectContaining({ number: 'HD-XL-1', lines: 2, ok: true }),
      expect.objectContaining({ number: 'HD-XL-BAD', ok: false }),
    ]);
    expect((await get('hr1', '/contracts?q=HD-XL')).body.total).toBe(0);

    const done = await upload('hr1', buf, true);
    expect(done.body.contracts[0].id).toBeTruthy();
    const list = await get('hr1', '/contracts?q=HD-XL');
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].value.monthlyExVat).toBe(28_000_000);

    // chạy lại: hợp đồng đã có bị báo lỗi, không nhân đôi
    const again = await upload('hr1', buf, true);
    expect(again.body.contracts[0].ok).toBe(false);
    expect((await get('hr1', '/contracts?q=HD-XL')).body.total).toBe(1);
  });

  it('template downloads and sc4 is refused', async () => {
    const t = await http()
      .get('/contracts/import-template')
      .set(await auth('hr1'));
    expect(t.status).toBe(200);
    expect((await upload('sc4', await xlsxOf([row('X', 's1', 1, 1)]), false)).status).toBe(403);
  });
});
