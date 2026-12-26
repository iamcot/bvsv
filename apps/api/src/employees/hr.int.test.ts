import { scanLaborContractExpiry } from '@bvsv/core';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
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

describe.skipIf(!hasDb)('extended HR: labor contracts, onboarding, standby, health, termination', () => {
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
  const call = async (m: 'get' | 'post' | 'patch', u: string, url: string, body?: object) => {
    const server = request(app.getHttpServer());
    const r = server[m](url).set(await auth(u));
    return body ? r.send(body) : r;
  };
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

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
    await app.init();
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('labor contracts: validate, list, update, expiring list and expiry reminders', async () => {
    const e1 = id('e1');
    await call('post', 'admin', `/employees/${e1}/labor-contracts`, {
      contractNo: 'HD-1',
      type: 'fixed_term',
      startDate: day(-300),
    }).then((r) => expect(r.status).toBe(400)); // có thời hạn mà thiếu ngày kết thúc
    await call('post', 'admin', `/employees/${e1}/labor-contracts`, {
      contractNo: 'HD-1',
      type: 'indefinite',
      startDate: day(-300),
      endDate: day(10),
    }).then((r) => expect(r.status).toBe(400));
    const ok = await call('post', 'admin', `/employees/${e1}/labor-contracts`, {
      contractNo: 'HD-1',
      type: 'fixed_term',
      startDate: day(-300),
      endDate: day(20),
      salaryNote: 'Lương cơ bản 6tr',
    });
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({ contractNo: 'HD-1', status: 'active', type: 'fixed_term' });
    await call('post', 'admin', `/employees/${id('e3')}/labor-contracts`, {
      contractNo: 'HD-3',
      type: 'indefinite',
      startDate: day(-30),
    }).then((r) => expect(r.status).toBe(201));
    const list = await call('get', 'admin', `/employees/${e1}/labor-contracts`);
    expect(list.body).toHaveLength(1);
    const exp = await call('get', 'admin', '/labor-contracts/expiring?days=30');
    expect(exp.body.items.map((c: { contractNo: string }) => c.contractNo)).toEqual(['HD-1']);
    expect(exp.body.items[0].daysLeft).toBe(20);
    expect((await call('get', 'admin', '/labor-contracts/expiring?days=10')).body.total).toBe(0);
    // quyền: người chỉ đọc không tạo được
    await call('post', 'off1', `/employees/${e1}/labor-contracts`, {
      contractNo: 'X',
      type: 'indefinite',
      startDate: day(0),
    }).then((r) => expect([401, 403]).toContain(r.status));
    // nhắc hết hạn: mốc 30 ngày đã tới (còn 20 ngày), chạy lại không báo trùng
    const first = await scanLaborContractExpiry(fx.db, new Date());
    expect(first.sent).toBe(1);
    expect((await scanLaborContractExpiry(fx.db, new Date())).sent).toBe(0);
    const bell = (await fx.db.notification.findMany()).filter(
      (n) => (n.payload as { kind?: string }).kind === 'labor_contract_expiring',
    );
    expect(bell.length).toBeGreaterThan(0);
    // quá hạn thì chuyển expired
    await call('patch', 'admin', `/labor-contracts/${ok.body.id}`, { endDate: day(-1) }).then((r) =>
      expect(r.status).toBe(200),
    );
    expect((await scanLaborContractExpiry(fx.db, new Date())).expired).toBe(1);
    expect((await fx.db.laborContract.findUniqueOrThrow({ where: { id: ok.body.id } })).status).toBe(
      'expired',
    );
  });

  it('health fields: height/weight open, health note only with sensitive permission, stored encrypted', async () => {
    const e2 = id('e2');
    const r = await call('patch', 'admin', `/employees/${e2}`, {
      heightCm: 172,
      weightKg: 65.5,
      healthNote: 'Cận nhẹ',
      healthCheckedAt: '2026-11-01',
    });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({
      heightCm: 172,
      weightKg: 65.5,
      healthNote: 'Cận nhẹ',
      healthCheckedAt: '2026-11-01',
    });
    const emp = await fx.db.employee.findUniqueOrThrow({ where: { id: e2 }, include: { person: true } });
    expect(emp.person.healthNoteEnc).not.toContain('Cận');
    const lead = await call('get', 'hrhead', `/employees/${e2}`);
    expect(lead.body.healthNote).toBeNull();
    await call('patch', 'hrhead', `/employees/${e2}`, { healthNote: 'x' }).then((x) =>
      expect(x.status).toBe(403),
    );
    await call('patch', 'hr1', `/employees/${e2}`, { heightCm: 50 }).then((x) => expect(x.status).toBe(400));
  });

  it('standby: switch active <-> standby and filter', async () => {
    const e2 = id('e2');
    await call('patch', 'admin', `/employees/${e2}`, { status: 'standby' }).then((r) =>
      expect(r.body.status).toBe('standby'),
    );
    const l = await call('get', 'admin', '/employees?status=standby');
    expect(l.body.items.map((x: { id: string }) => x.id)).toContain(e2);
    await call('patch', 'admin', `/employees/${e2}`, { status: 'active' }).then((r) =>
      expect(r.body.status).toBe('active'),
    );
  });

  it('onboarding: pending record is approved or rejected with a note', async () => {
    const mk = (cccd: string) =>
      call('post', 'admin', '/employees', {
        fullName: 'Tiếp Nhận Thử',
        cccd,
        orgUnitId: id('cn1'),
        startDate: day(0),
        onboarding: true,
      });
    const a = await mk('079099000111');
    expect(a.status).toBe(201);
    expect(a.body.status).toBe('pending');
    await mk('079099000111').then((r) => expect(r.status).toBe(409)); // đang chờ duyệt thì không nộp lại
    await call('patch', 'admin', `/employees/${a.body.id}`, { status: 'active' }).then((r) =>
      expect(r.status).toBe(400),
    );
    await call('post', 'admin', `/employees/${a.body.id}/reject`, {}).then((r) => expect(r.status).toBe(400));
    const rej = await call('post', 'admin', `/employees/${a.body.id}/reject`, {
      note: 'Thiếu giấy khám sức khỏe',
    });
    expect(rej.body.status).toBe('rejected');
    await call('post', 'admin', `/employees/${a.body.id}/approve`, {}).then((r) =>
      expect(r.status).toBe(409),
    );
    const b = await mk('079099000222');
    const ok = await call('post', 'admin', `/employees/${b.body.id}/approve`, { note: 'Đủ hồ sơ' });
    expect(ok.body.status).toBe('active');
    const c = await mk('079099000333');
    const sb = await call('post', 'admin', `/employees/${c.body.id}/approve`, { standby: true });
    expect(sb.body.status).toBe('standby');
  });

  it('terminate: closes the period, ends assignment and contracts, rotates QR, locks the account', async () => {
    const e1 = id('e1');
    const before = await fx.db.employee.findUniqueOrThrow({ where: { id: e1 } });
    await fx.db.laborContract.create({
      data: {
        employeeId: e1,
        contractNo: 'HD-T',
        type: 'indefinite',
        startDate: new Date('2026-01-01T00:00:00Z'),
      },
    });
    const bad = await call('post', 'admin', `/employees/${e1}/terminate`, {
      endDate: day(0),
      endReason: 'fired',
    });
    expect(bad.status).toBe(400);
    const r = await call('post', 'admin', `/employees/${e1}/terminate`, {
      endDate: day(0),
      endReason: 'terminated',
      note: 'Vi phạm nội quy',
    });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'resigned', endReason: 'terminated' });
    const after = await fx.db.employee.findUniqueOrThrow({
      where: { id: e1 },
      include: { periods: true, assignments: true, laborContracts: true },
    });
    expect(after.status).toBe('resigned');
    expect(after.qrToken).not.toBe(before.qrToken);
    expect(after.periods.every((p) => p.endDate && p.endReason === 'terminated')).toBe(true);
    expect(after.assignments.every((x) => x.toDate)).toBe(true);
    expect(after.laborContracts.filter((c) => c.status === 'active')).toHaveLength(0);
    await call('post', 'admin', `/employees/${e1}/terminate`, {
      endDate: day(0),
      endReason: 'resigned',
    }).then((x) => expect(x.status).toBe(409));
    const list = await call('get', 'admin', `/employees/resigned?from=${day(-1)}&to=${day(1)}`);
    expect(list.body.items.map((x: { employeeId: string }) => x.employeeId)).toContain(e1);
    expect(list.body.items.find((x: { employeeId: string }) => x.employeeId === e1)).toMatchObject({
      endReason: 'terminated',
      note: 'Vi phạm nội quy',
    });
    const none = await call('get', 'admin', `/employees/resigned?reason=abandoned`);
    expect(none.body.items.map((x: { employeeId: string }) => x.employeeId)).not.toContain(e1);
  });

  it('stores the extended profile and transfers people within scope only', async () => {
    const e1 = id('e1');
    const patched = await call('patch', 'admin', `/employees/${e1}`, {
      company: 'Sao Vàng FB',
      staffNo: '0825001',
      officerId: id('e2'),
      relativePhone: '0900000000',
      socialInsuranceFrom: '2025-06',
      dossier: { summary: 'G', items: { resume: { done: true, date: '2025-06-23' } } },
    });
    expect(patched.status).toBe(200);
    expect(patched.body).toMatchObject({
      company: 'Sao Vàng FB',
      staffNo: '0825001',
      officer: { id: id('e2') },
      dossier: { items: { resume: { done: true } } },
    });
    await call('patch', 'admin', `/employees/${e1}`, { officerId: e1 }).then((r) =>
      expect(r.status).toBe(400),
    );

    const unit = patched.body.orgUnit.id as string;
    const moved = await call('post', 'admin', '/employees/transfer', {
      ids: [e1],
      orgUnitId: unit,
      officerId: null,
    });
    expect(moved.status).toBe(201);
    const after = await call('get', 'admin', `/employees/${e1}`);
    expect(after.body.officer).toBeNull();
    await call('post', 'admin', '/employees/transfer', {
      ids: ['00000000-0000-0000-0000-000000000000'],
      orgUnitId: unit,
    }).then((r) => expect(r.status).toBe(403));
  });
});
