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
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe.skipIf(!hasDb)('report tables D6 (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const get = async (u: string, url: string) => {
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
    return request(app.getHttpServer())
      .get(url)
      .set({ Authorization: `Bearer ${tokens.get(u)}` });
  };
  let key = 0;

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    const { db } = fx;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'D6NGAY12',
        name: 'Ngày 12h',
        startTime: '07:00',
        endTime: '19:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '06:00',
        checkinTo: '08:00',
        checkoutFrom: '18:30',
        checkoutTo: '20:30',
      },
    });
    const day = (emp: string, date: string, worked: number, units: number) =>
      db.attendanceDay.create({
        data: {
          employeeId: id(emp),
          siteId: id('s1'),
          shiftTemplateId: shift.id,
          workDate: d(date),
          inAt: new Date(`${date}T00:00:00Z`),
          workedMinutes: worked,
          workUnits: units,
          status: 'ok',
          computedAt: new Date(),
        },
      });
    await day('e1', '2026-12-10', 800, 1.5); // vượt 80 phút
    await day('e1', '2026-12-11', 720, 1.5); // đúng giờ
    await day('e2', '2026-12-10', 600, 1);
    const ev = (method: 'qr' | 'manual' | 'face', at: string) =>
      db.attendanceEvent.create({
        data: {
          employeeId: id('e1'),
          siteId: id('s1'),
          kind: 'in',
          method,
          serverAt: new Date(at),
          actorUserId: id('u_off1'),
          idempotencyKey: `d6-key-${++key}-xxxxxxxxxxxxxxxxxx`,
        },
      });
    await ev('qr', '2026-12-10T00:00:00Z');
    await ev('manual', '2026-12-10T00:05:00Z');
    await ev('manual', '2026-12-11T00:05:00Z');
    await ev('face', '2026-12-09T00:05:00Z'); // kỳ trước
    await db.employmentPeriod.create({ data: { employeeId: id('e2'), startDate: d('2026-12-08') } });
    // Dữ liệu chất lượng cho báo cáo chất lượng dịch vụ.
    await db.siteInspection.create({
      data: { siteId: id('s1'), inspectDate: d('2026-12-10'), inspectorUserId: id('u_off1'), score: 70 },
    });
    await db.siteInspection.create({
      data: { siteId: id('s1'), inspectDate: d('2026-12-11'), inspectorUserId: id('u_off1'), score: 90 },
    });
    await db.customerComplaint.create({
      data: {
        siteId: id('s1'),
        receivedOn: d('2026-12-10'),
        content: 'Bảo vệ đi trễ',
        createdBy: id('u_off1'),
      },
    });
    await db.securityIncident.create({
      data: {
        siteId: id('s1'),
        occurredAt: new Date('2026-12-10T03:00:00Z'),
        category: 'theft',
        severity: 'major',
        description: 'Mất đồ',
        createdBy: id('u_off1'),
      },
    });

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

  it('catalog lists runnable reports and the coming-soon ones', async () => {
    const r = await get('hrhead', '/report-tables');
    expect(r.status).toBe(200);
    expect(r.body.reports.map((x: { type: string }) => x.type)).toEqual(
      expect.arrayContaining([
        'recruitment',
        'site-stability',
        'overtime',
        'contract-vs-actual',
        'method-rate',
        'quality',
        'attendance',
        'acceptance',
      ]),
    );
    expect(r.body.comingSoon).toEqual([]);
  });

  it('overtime counts only minutes above paid hours', async () => {
    const r = await get('hrhead', '/report-tables/overtime?from=2026-12-10&to=2026-12-11');
    expect(r.status).toBe(200);
    expect(r.body.rows).toHaveLength(1);
    expect(r.body.rows[0]).toMatchObject({ otShifts: 1, otHours: 1.33, shifts: 2 });
  });

  it('method rate per officer with previous period', async () => {
    const r = await get('hrhead', '/report-tables/method-rate?from=2026-12-10&to=2026-12-11&compare=1');
    expect(r.status).toBe(200);
    expect(r.body.compare).toEqual({ from: '2026-12-08', to: '2026-12-09' });
    expect(r.body.rows[0]).toMatchObject({ total: 3, qr: 1, manual: 2, manualPct: 66.7, totalPrev: 1 });
  });

  it('quality report combines inspections, complaints and incidents', async () => {
    const r = await get('hrhead', '/report-tables/quality?from=2026-12-10&to=2026-12-11');
    expect(r.status).toBe(200);
    const s1 = r.body.rows.find((x: { key: string }) => x.key === id('s1'));
    expect(s1).toMatchObject({
      inspections: 2,
      avgScore: 80,
      complaints: 1,
      openComplaints: 1,
      incidents: 1,
      seriousIncidents: 1,
    });
  });

  it('attendance report counts shifts and on-time share per site', async () => {
    const r = await get('hrhead', '/report-tables/attendance?from=2026-12-10&to=2026-12-11');
    expect(r.status).toBe(200);
    const s1 = r.body.rows.find((x: { key: string }) => x.key === id('s1'));
    expect(s1).toMatchObject({ shifts: 3, ok: 3, onTimePct: 100, unlocked: 3, workUnits: 4 });
  });

  it('acceptance report is empty without reports', async () => {
    const r = await get('hrhead', '/report-tables/acceptance?from=2026-12-01&to=2026-12-31');
    expect(r.status).toBe(200);
    expect(r.body.rows).toEqual([]);
  });

  it('site stability reports guards and regular share', async () => {
    const r = await get('hrhead', '/report-tables/site-stability?from=2026-12-10&to=2026-12-11');
    expect(r.status).toBe(200);
    const s1 = r.body.rows.find((x: { key: string }) => x.key === id('s1'));
    expect(s1).toMatchObject({ guards: 2, guardDays: 3, newGuards: 2 });
  });

  it('exports xlsx and rejects unknown report or bad range', async () => {
    const x = await get('hrhead', '/report-tables/recruitment?from=2026-12-01&to=2026-12-31&format=xlsx');
    expect(x.status).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
    expect((await get('hrhead', '/report-tables/nope?from=2026-12-01&to=2026-12-31')).status).toBe(404);
    expect((await get('hrhead', '/report-tables/overtime?from=2025-01-01&to=2026-12-31')).status).toBe(400);
  });
});
