import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { workDateOf } from '@bvsv/shared';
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

describe.skipIf(!hasDb)('book lock (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const http = () => request(app.getHttpServer());
  const auth = async (u: string) => {
    if (!tokens.has(u))
      tokens.set(
        u,
        (await http().post('/auth/login').send({ username: u, password: PASSWORD }).expect(200)).body
          .accessToken,
      );
    return { Authorization: `Bearer ${tokens.get(u)}` };
  };
  const get = async (u: string, url: string) =>
    http()
      .get(url)
      .set(await auth(u));
  const post = async (u: string, url: string, body: object = {}) =>
    http()
      .post(url)
      .set(await auth(u))
      .send(body);
  const put = async (u: string, url: string, body: object) =>
    http()
      .put(url)
      .set(await auth(u))
      .send(body);
  const yesterday = workDateOf(new Date(Date.now() - 86_400_000));
  const today = workDateOf(new Date());
  let contractId = '';
  const receivable = (u: string, from: string, to: string) =>
    post(u, '/receivables', { contractId, periodFrom: from, periodTo: to, amount: 1_000_000 });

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
    const c = await post('hr1', '/contracts', {
      number: 'HD-KS-1',
      customerId: id('acb'),
      orgUnitId: id('cn1'),
      status: 'active',
      startDate: '2025-01-01',
      endDate: '2030-12-31',
      vatPercent: 8,
      lines: [
        {
          siteId: id('s1'),
          positionName: 'Cổng',
          serviceTypeId: t.body.id,
          quantity: 1,
          unitPrice: 1_000_000,
        },
      ],
    });
    contractId = c.body.id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await closePrisma();
    await fx?.db.$disconnect();
  });

  it('nothing is locked until the admin sets a date', async () => {
    expect((await get('hr1', '/book-lock')).body.lockDate).toBeNull();
    expect((await receivable('hr1', '2026-01-01', '2026-01-31')).status).toBe(200);
  });

  it('only admins set the date, and only up to yesterday', async () => {
    expect((await put('hr1', '/book-lock', { lockDate: yesterday })).status).toBe(403);
    expect((await put('admin', '/book-lock', { lockDate: today })).status).toBe(400);
    const ok = await put('admin', '/book-lock', { lockDate: yesterday, note: 'Chốt số liệu' });
    expect(ok.status).toBe(200);
    expect(ok.body.lockDate).toBe(yesterday);
    expect(ok.body.history[0]).toMatchObject({ action: 'lock', lockDate: yesterday });
    // lower needs a note
    expect((await put('admin', '/book-lock', { lockDate: '2026-01-15' })).status).toBe(400);
  });

  it('blocks locked data, allows open data', async () => {
    const blocked = await receivable('hr1', '2026-02-01', '2026-02-28');
    expect(blocked.status).toBe(423);
    expect(blocked.body.code).toBe('book_locked');
    // dữ liệu kỳ sau mốc vẫn làm được
    expect((await receivable('hr1', '2030-01-01', '2030-01-31')).status).toBe(200);
  });

  it('unlock request: approved grant is per person, group, range and expiry', async () => {
    const bad = await post('hr1', '/book-lock/requests', {
      domains: ['contracts'],
      fromDate: '2026-02-01',
      toDate: '2026-02-28',
      reason: 'ngắn',
    });
    expect(bad.status).toBe(400);
    const req = await post('hr1', '/book-lock/requests', {
      domains: ['contracts'],
      fromDate: '2026-02-01',
      toDate: '2026-02-28',
      reason: 'Nhập thiếu khoản phải thu tháng 2',
      hours: 2,
    });
    expect(req.status).toBe(201);
    expect(req.body.status).toBe('pending');
    // đang chờ duyệt chưa đủ
    expect((await receivable('hr1', '2026-02-01', '2026-02-28')).status).toBe(423);
    // người xin không tự duyệt được
    expect((await post('hr1', `/book-lock/requests/${req.body.id}/decide`, { approve: true })).status).toBe(
      403,
    );
    // từ chối phải có lý do
    expect(
      (await post('admin', `/book-lock/requests/${req.body.id}/decide`, { approve: false })).status,
    ).toBe(400);
    const ok = await post('admin', `/book-lock/requests/${req.body.id}/decide`, { approve: true, hours: 1 });
    expect(ok.status).toBe(200);
    expect(ok.body.status).toBe('approved');

    expect((await receivable('hr1', '2026-02-01', '2026-02-28')).status).toBe(200);
    // ngoài khoảng ngày
    expect((await receivable('hr1', '2026-03-01', '2026-03-31')).status).toBe(423);
    // người khác không dùng chung được
    expect((await receivable('hrhead', '2026-02-01', '2026-02-28')).status).toBe(423);
    // nhóm khác (lương) vẫn khóa
    const cost = await post('admin', '/site-costs', {
      siteId: id('s1'),
      month: '2026-02',
      category: 'other',
      amount: 1000,
    });
    expect(cost.status).toBe(423);

    // hết hạn
    await fx.db.bookUnlockRequest.update({
      where: { id: req.body.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await receivable('hr1', '2026-02-01', '2026-02-28')).status).toBe(423);
    const list = await get('hr1', '/book-lock/requests');
    expect(list.body[0]).toMatchObject({ status: 'approved', expired: true });
  });

  it('admin can revoke an active grant, and the audit log keeps the trail', async () => {
    const req = await post('hr1', '/book-lock/requests', {
      domains: ['contracts'],
      fromDate: '2026-03-01',
      toDate: '2026-03-31',
      reason: 'Sửa phụ lục tháng 3 cho khớp',
    });
    await post('admin', `/book-lock/requests/${req.body.id}/decide`, { approve: true });
    expect((await receivable('hr1', '2026-03-01', '2026-03-31')).status).toBe(200);
    expect((await post('admin', `/book-lock/requests/${req.body.id}/revoke`)).status).toBe(200);
    expect((await receivable('hr1', '2026-03-05', '2026-03-31')).status).toBe(423);
    const actions = (await fx.db.auditLog.findMany({ select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        'book_lock.lock',
        'book_unlock.request',
        'book_unlock.approve',
        'book_unlock.revoke',
      ]),
    );
  });

  it('attendance corrections on a locked day need an unlock too', async () => {
    await put('admin', '/book-lock', { lockDate: yesterday, note: 'Khóa lại' });
    const body = {
      employeeId: id('e1'),
      workDate: yesterday,
      type: 'forgot_in',
      proposed: { inAt: `${yesterday}T00:05:00.000Z` },
      reason: 'Quên chấm vào ca sáng',
    };
    const r = await post('hr1', '/requests', body);
    expect(r.status).toBe(423);
    expect(r.body.code).toBe('book_locked');
    // có quyền mở nhóm chấm công thì qua bước khóa sổ (sau đó có thể vướng quy tắc khác, nhưng không còn là 423)
    const req = await post('hr1', '/book-lock/requests', {
      domains: ['attendance'],
      fromDate: yesterday,
      toDate: yesterday,
      reason: 'Bù đơn giải trình quên chấm',
    });
    await post('admin', `/book-lock/requests/${req.body.id}/decide`, { approve: true });
    expect((await post('hr1', '/requests', body)).status).not.toBe(423);
  });

  it('contract dates, lines and allowances respect the lock', async () => {
    await put('admin', '/book-lock', { lockDate: yesterday, note: 'Khóa lại' });
    const patch = async (u: string, url: string, body: object) =>
      http()
        .patch(url)
        .set(await auth(u))
        .send(body);
    // đổi ngày hết hạn trong vùng đã khóa
    const end = await patch('hrhead', `/contracts/${contractId}`, { endDate: '2026-06-30' });
    expect(end.status).toBe(423);
    // phụ cấp bắt đầu từ ngày đã khóa
    const al = await post('admin', '/employee-allowances', {
      employeeId: id('e1'),
      name: 'Phụ cấp thử',
      amount: 100000,
      fromDate: '2026-01-01',
    });
    expect(al.status).toBe(423);
    const wage = await post('admin', '/employee-wages', {
      employeeId: id('e1'),
      wageRateId: id('e1'),
      fromDate: '2026-01-01',
    });
    expect([400, 404, 423]).toContain(wage.status);
    expect(wage.status === 423 || wage.body.code !== 'book_locked').toBe(true);
  });

  it('lowering or clearing the lock needs a reason; clearing frees everything', async () => {
    expect(
      (await put('admin', '/book-lock', { lockDate: '2026-01-15', note: 'Hạ mốc để sửa lại' })).body.lockDate,
    ).toBe('2026-01-15');
    expect((await receivable('hr1', '2026-04-01', '2026-04-30')).status).toBe(200);
    const noNote = await http()
      .delete('/book-lock')
      .set(await auth('admin'))
      .send({});
    expect(noNote.status).toBe(400);
    const cleared = await http()
      .delete('/book-lock')
      .set(await auth('admin'))
      .send({ note: 'Mở lại' });
    expect(cleared.body.lockDate).toBeNull();
  });
});
