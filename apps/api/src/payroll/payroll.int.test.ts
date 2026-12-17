import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module.js';
import { configureApp } from '../common/app-setup.js';
import { AUTH_CONFIG, type AuthConfig } from '../common/config.js';
import { KV, MemoryKv } from '../common/kv.js';
import { XLSX_MIME } from '../common/xlsx.js';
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
const MONTH = '2026-03';
const day = (d: number) => new Date(`${MONTH}-${String(d).padStart(2, '0')}T00:00:00.000Z`);

describe.skipIf(!hasDb)('payroll and costs (real DB)', () => {
  let app: INestApplication;
  let fx: Fixture;
  const tokens = new Map<string, string>();
  const id = (k: string) => fx.ids[k] as string;
  const call = (m: 'post' | 'get' | 'patch' | 'put' | 'delete', u: string, url: string, body?: object) => {
    const p = (async () => {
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
      const agent = request(app.getHttpServer());
      const req = agent[m](url).set({ Authorization: `Bearer ${tokens.get(u)}` });
      return body ? req.send(body) : req;
    })();
    return Object.assign(p, {
      expect: async (status: number) => {
        const r = await p;
        expect(r.status, JSON.stringify(r.body)).toBe(status);
        return r;
      },
    });
  };

  beforeAll(async () => {
    process.env.APP_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString('base64');
    fx = await seedFixture();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AUTH_CONFIG)
      .useValue(cfg)
      .overrideProvider(KV)
      .useValue(new MemoryKv())
      .compile();
    app = mod.createNestApplication();
    configureApp(app);
    await app.init();

    const db = fx.db;
    const shift = await db.shiftTemplate.create({
      data: {
        code: 'D12',
        name: 'Ngày 12h',
        startTime: '06:00',
        endTime: '18:00',
        paidHours: 12,
        workUnits: 1.5,
        checkinFrom: '05:00',
        checkinTo: '07:00',
        checkoutFrom: '17:00',
        checkoutTo: '19:00',
      },
    });
    fx.ids.shift = shift.id;
    // e1 (cn1): 10 ngày 12h tại s1 + 5 ngày tại s2 (đều đã khóa), một ngày 8/3 là ngày lễ hệ số 3
    const mk = (employeeId: string, siteId: string, d: number, mins = 720, locked = true) =>
      db.attendanceDay.create({
        data: {
          employeeId,
          siteId,
          shiftTemplateId: shift.id,
          workDate: day(d),
          workedMinutes: mins,
          nightMinutes: 0,
          workUnits: 1.5,
          status: 'ok',
          lockedAt: locked ? new Date() : null,
          computedAt: new Date(),
        },
      });
    for (let d = 1; d <= 10; d++) await mk(id('e1'), id('s1'), d);
    for (let d = 11; d <= 15; d++) await mk(id('e1'), id('s2'), d);
    await db.holiday.create({ data: { date: day(8), name: 'Lễ thử', multiplier: 3 } });
    await mk(id('e2'), id('s1'), 1, 480, false); // chưa khóa
    // Hợp đồng + nghiệm thu: s1 doanh thu 20 triệu đã duyệt, s2 nháp 5 triệu
    const contract = await db.contract.create({
      data: {
        number: 'HD-PAY-1',
        customerId: id('acb'),
        orgUnitId: id('cn1'),
        status: 'active',
        startDate: day(1),
        endDate: new Date('2027-03-01T00:00:00Z'),
      },
    });
    const acc = (siteId: string, amount: number, status: 'draft' | 'approved') =>
      db.acceptanceReport.create({
        data: {
          contractId: contract.id,
          siteId,
          month: MONTH,
          status,
          requiredHours: 100,
          actualHours: 100,
          amount,
          vatPercent: 8,
          vatAmount: amount * 0.08,
          total: amount * 1.08,
          detail: { lines: [], warnings: [] },
          computedAt: new Date(),
        },
      });
    await acc(id('s1'), 20_000_000, 'approved');
    await acc(id('s2'), 5_000_000, 'draft');
  });
  afterAll(async () => {
    await app?.close();
    await closePrisma();
  });

  let rateId = '';
  let runId = '';

  it('chỉ vai trò có payroll.* thấy; chỉ huy mục tiêu 403', async () => {
    await call('get', 'sc4', '/wage-rates').then((r) => expect(r.status).toBe(403));
    await call('get', 'off1', '/payroll/runs?month=' + MONTH).then((r) => expect(r.status).toBe(403));
    await call('get', 'lead', '/wage-rates').then((r) => expect(r.status).toBe(200));
    await call('post', 'lead', '/wage-rates', { code: 'X', name: 'X', basis: 'monthly', amount: 1 }).then(
      (r) => expect(r.status).toBe(403),
    );
  });

  it('danh mục mức lương: tạo, trùng mã 409, sửa', async () => {
    const r = await call('post', 'hrhead', '/wage-rates', {
      code: 'BV1',
      name: 'Bảo vệ bậc 1',
      basis: 'monthly',
      amount: 8_320_000,
    }).expect(201);
    rateId = r.body.id;
    await call('post', 'hrhead', '/wage-rates', {
      code: 'BV1',
      name: 'Trùng',
      basis: 'monthly',
      amount: 1,
    }).then((x) => expect(x.status).toBe(409));
    await call('patch', 'hrhead', `/wage-rates/${rateId}`, { nightPercent: 40 }).expect(200);
    const list = await call('get', 'hrhead', '/wage-rates').expect(200);
    expect(list.body[0]).toMatchObject({ code: 'BV1', amount: 8_320_000, nightPercent: 40 });
    await call('patch', 'hrhead', `/wage-rates/${rateId}`, { nightPercent: 30 }).expect(200);
  });

  it('gán mức lương: đóng dòng cũ khi đổi, nhân viên ngoài phạm vi 404', async () => {
    await call('post', 'hrhead', '/employee-wages', {
      employeeId: id('e1'),
      wageRateId: rateId,
      fromDate: '2026-01-01',
    }).expect(200);
    await call('post', 'hr1', '/employee-wages', {
      employeeId: id('e1'),
      wageRateId: rateId,
      amountOverride: 9_000_000,
      fromDate: '2026-02-01',
    }).then((r) => expect(r.status).toBe(403)); // hr_branch không có payroll.write
    await call('post', 'hrhead', '/employee-wages', {
      employeeId: id('e1'),
      wageRateId: rateId,
      amountOverride: 9_000_000,
      fromDate: '2026-02-01',
    }).expect(200);
    const w = await call('get', 'hrhead', `/employee-wages?employeeId=${id('e1')}`).expect(200);
    expect(w.body).toHaveLength(2);
    expect(w.body[1]).toMatchObject({ fromDate: '2026-01-01', toDate: '2026-01-31' });
    expect(w.body[0]).toMatchObject({ effectiveAmount: 9_000_000, toDate: null });
    await call('post', 'hrhead', '/employee-wages', {
      employeeId: id('e1'),
      wageRateId: rateId,
      fromDate: '2026-02-01',
    }).then((r) => expect(r.status).toBe(409));
    // e4 thuộc cn3 (miền Nam), hrhead ở miền Bắc: không thấy
    await call('post', 'hrhead', '/employee-wages', {
      employeeId: id('e4'),
      wageRateId: rateId,
      fromDate: '2026-01-01',
    }).then((r) => expect(r.status).toBe(404));
  });

  it('phụ cấp: tạo, sửa, xóa; ngày kết thúc trước ngày bắt đầu 400', async () => {
    const c = await call('post', 'hrhead', '/employee-allowances', {
      employeeId: id('e1'),
      name: 'Chức vụ',
      amount: 500_000,
      fromDate: '2026-01-01',
    }).expect(201);
    await call('post', 'hrhead', '/employee-allowances', {
      employeeId: id('e1'),
      name: 'Sai',
      amount: 1,
      fromDate: '2026-02-01',
      toDate: '2026-01-01',
    }).then((r) => expect(r.status).toBe(400));
    await call('patch', 'hrhead', `/employee-allowances/${c.body.id}`, { amount: 600_000 }).expect(200);
    const list = await call('get', 'hrhead', `/employee-allowances?employeeId=${id('e1')}`).expect(200);
    expect(list.body[0].amount).toBe(600_000);
  });

  it('công tính lương: giờ công, giờ lễ quy đổi, ngày chưa khóa', async () => {
    const r = await call('get', 'hrhead', `/payroll/timesheet?month=${MONTH}`).expect(200);
    const e1 = r.body.rows.find((x: { employeeId: string }) => x.employeeId === id('e1'));
    expect(e1).toMatchObject({
      workDays: 15,
      workedHours: 180,
      holidayExtraHours: 24,
      unlockedDays: 0,
      sites: 2,
    });
    const e2 = r.body.rows.find((x: { employeeId: string }) => x.employeeId === id('e2'));
    expect(e2.unlockedDays).toBe(1);
  });

  it('tính bảng lương nháp: lương, phụ cấp, bảo hiểm, chia theo mục tiêu', async () => {
    const r = await call('post', 'hrhead', '/payroll/runs', { month: MONTH, orgUnitId: id('cn1') }).expect(
      200,
    );
    runId = r.body.id;
    expect(r.body.status).toBe('draft');
    const l = r.body.lines.find((x: { employeeId: string }) => x.employeeId === id('e1'));
    // 9.000.000 / 208 giờ × 180 giờ; lễ: 24 giờ cộng thêm; phụ cấp 600.000
    const hourly = 9_000_000 / 208;
    expect(l.basePay).toBe(Math.round((9_000_000 * 180) / 208));
    expect(l.holidayPay).toBe(Math.round(24 * hourly));
    expect(l.allowance).toBe(600_000);
    expect(l.employeeInsurance).toBe(945_000);
    expect(l.net).toBe(l.gross - 945_000);
    const e2 = r.body.lines.find((x: { employeeId: string }) => x.employeeId === id('e2'));
    expect(e2.warnings).toEqual(expect.arrayContaining(['Chưa có mức lương']));
    expect(r.body.unlockedDays).toBe(1);
  });

  it('khoản trừ nhập tay được giữ khi tính lại; chưa khóa hết thì không duyệt', async () => {
    const run = await call('get', 'hrhead', `/payroll/runs/${runId}`).expect(200);
    const l = run.body.lines.find((x: { employeeId: string }) => x.employeeId === id('e1'));
    const p = await call('patch', 'hrhead', `/payroll/lines/${l.id}`, {
      deduction: 200_000,
      deductionNote: 'Tạm ứng',
    }).expect(200);
    expect(p.body.net).toBe(l.gross - l.employeeInsurance - 200_000);
    const again = await call('post', 'hrhead', '/payroll/runs', {
      month: MONTH,
      orgUnitId: id('cn1'),
    }).expect(200);
    const l2 = again.body.lines.find((x: { employeeId: string }) => x.employeeId === id('e1'));
    expect(l2.deduction).toBe(200_000);
    await call('post', 'hrhead', `/payroll/runs/${runId}/approve`).then((r) => expect(r.status).toBe(409));
  });

  it('doanh thu và chi phí theo mục tiêu; biên bản nháp không tính doanh thu', async () => {
    await call('post', 'hrhead', '/site-costs', {
      siteId: id('s1'),
      month: MONTH,
      category: 'equipment',
      amount: 300_000,
    }).expect(201);
    const o = await call('get', 'hrhead', `/finance/overview?month=${MONTH}`).expect(200);
    const s1 = o.body.rows.find((x: { siteId: string }) => x.siteId === id('s1'));
    const s2 = o.body.rows.find((x: { siteId: string }) => x.siteId === id('s2'));
    expect(s1.revenue).toBe(20_000_000);
    expect(s2.revenue).toBe(0);
    expect(s2.pendingRevenue).toBe(5_000_000);
    expect(s1.costs.equipment).toBe(300_000);
    // chi phí quản lý 1.263.000 mỗi bảo vệ, chia theo giờ công: e1 10:5 giờ giữa s1, s2; e2 chỉ ở s1
    expect(s1.costs.management).toBe(842_000 + 1_263_000);
    expect(s2.costs.management).toBe(421_000);
    expect(s1.costs.management + s2.costs.management).toBe(2 * 1_263_000);
    expect(s1.payroll).toBe('draft');
    // lương e1 chia 10:5 giữa s1 và s2
    expect(s1.costs.salary).toBeGreaterThan(s2.costs.salary);
    expect(s1.costs.salary + s2.costs.salary).toBe(o.body.totals.costs.salary);
    expect(o.body.totals.profit).toBe(o.body.totals.revenue - o.body.totals.cost);
    // lãnh đạo xem được, kế toán cũng; chỉ huy không
    await call('get', 'sc4', `/finance/overview?month=${MONTH}`).then((r) => expect(r.status).toBe(403));
    // hr_branch cn1 thấy s1,s2 nhưng không thấy mục tiêu ngoài phạm vi
    const hr = await call('get', 'lead', `/finance/overview?month=${MONTH}`).expect(200);
    expect(hr.body.rows.length).toBeGreaterThanOrEqual(2);
  });

  it('đổi mức chi phí quản lý mỗi bảo vệ', async () => {
    await call('patch', 'hrhead', '/finance/settings', { managementPerGuard: 900_000 }).expect(200);
    const o = await call('get', 'hrhead', `/finance/overview?month=${MONTH}`).expect(200);
    expect(o.body.rows.find((x: { siteId: string }) => x.siteId === id('s1')).costs.management).toBe(
      600_000 + 900_000,
    );
    await call('patch', 'lead', '/finance/settings', { managementPerGuard: 1 }).then((r) =>
      expect(r.status).toBe(403),
    );
  });

  it('chi phí văn phòng chi nhánh chia đều theo bảo vệ, rồi theo giờ công', async () => {
    await call('put', 'hrhead', '/office-costs', {
      orgUnitId: id('cn1'),
      month: MONTH,
      amount: 2_000_000,
    }).expect(200);
    await call('put', 'hrhead', '/office-costs', { orgUnitId: id('mb'), month: MONTH, amount: 1 }).then((r) =>
      expect(r.status).toBe(400),
    );
    await call('put', 'hrhead', '/office-costs', { orgUnitId: id('cn3'), month: MONTH, amount: 1 }).then(
      (r) => expect(r.status).toBe(404),
    );
    const list = await call('get', 'hrhead', `/office-costs?month=${MONTH}`).expect(200);
    expect(list.body.find((x: { orgUnitId: string }) => x.orgUnitId === id('cn1'))).toMatchObject({
      amount: 2_000_000,
      payrollEmployees: 2,
    });
    const o = await call('get', 'hrhead', `/finance/overview?month=${MONTH}`).expect(200);
    // 2 bảo vệ có công → mỗi người 1.000.000; e1 chia 2/3 cho s1, 1/3 cho s2; e2 toàn bộ s1
    const s1 = o.body.rows.find((x: { siteId: string }) => x.siteId === id('s1'));
    const s2 = o.body.rows.find((x: { siteId: string }) => x.siteId === id('s2'));
    expect(s1.costs.office).toBe(666_667 + 1_000_000);
    expect(s2.costs.office).toBe(333_333);
    await call('put', 'lead', '/office-costs', { orgUnitId: id('cn1'), month: MONTH, amount: 1 }).then((r) =>
      expect(r.status).toBe(403),
    );
  });

  it('hiệu quả hợp đồng gộp doanh thu và chi phí các mục tiêu', async () => {
    const r = await call('get', 'hrhead', `/finance/contracts?from=${MONTH}-01&to=${MONTH}-31`).expect(200);
    expect(r.body).toHaveLength(1);
    expect(r.body[0]).toMatchObject({ number: 'HD-PAY-1', revenue: 20_000_000, sites: 2 });
    expect(r.body[0].cost).toBeGreaterThan(0);
  });

  it('báo cáo doanh thu, chi phí nằm trong danh mục báo cáo và xuất Excel được', async () => {
    const cat = await call('get', 'lead', '/report-tables').expect(200);
    expect(cat.body.reports.map((x: { type: string }) => x.type)).toEqual(
      expect.arrayContaining(['revenue-cost', 'contract-efficiency']),
    );
    expect(cat.body.comingSoon.map((x: { type: string }) => x.type)).not.toContain('cost');
    const t = await call('get', 'lead', `/report-tables/revenue-cost?from=${MONTH}-01&to=${MONTH}-31`).expect(
      200,
    );
    expect(t.body.rows.length).toBeGreaterThanOrEqual(2);
    const x = await call(
      'get',
      'lead',
      `/report-tables/revenue-cost?from=${MONTH}-01&to=${MONTH}-31&format=xlsx`,
    ).expect(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
  });

  it('KPI chi nhánh có thêm doanh thu/chi phí theo quyền', async () => {
    const k = await call('get', 'lead', `/reports/kpi?from=${MONTH}-01&to=${MONTH}-31`).expect(200);
    expect(k.body.finance.totals.revenue).toBe(20_000_000);
    const b0 = k.body.branches[0];
    expect(b0.score.items).toHaveLength(7);
    expect(b0.score.coverage).toBeGreaterThan(0);
    expect(b0.explanation).toBeNull();
    const put = await call('put', 'lead', '/reports/kpi/explanation', {
      orgUnitId: b0.id,
      month: MONTH,
      text: 'Thiếu quân số do nghỉ dịp lễ, đã tuyển bổ sung.',
    });
    expect(put.status).toBe(200);
    const k3 = await call('get', 'lead', `/reports/kpi?from=${MONTH}-01&to=${MONTH}-31`).expect(200);
    expect(k3.body.branches[0].explanation.text).toContain('tuyển bổ sung');
    const k2 = await call('get', 'off1', `/reports/kpi?from=${MONTH}-01&to=${MONTH}-31`);
    if (k2.status === 200) expect(k2.body.finance).toBeNull();
  });

  it('xuất dữ liệu tính lương ra Excel', async () => {
    const r = await call('get', 'hrhead', `/payroll/export?month=${MONTH}`).expect(200);
    expect(r.headers['content-type']).toContain('spreadsheetml');
  });

  it('duyệt khi công đã khóa hết; bảng đã duyệt không tính lại, mở lại thì được', async () => {
    await fx.db.attendanceDay.updateMany({ data: { lockedAt: new Date() }, where: { lockedAt: null } });
    const ok = await call('post', 'hrhead', `/payroll/runs/${runId}/approve`).expect(200);
    expect(ok.body.status).toBe('approved');
    await call('post', 'hrhead', '/payroll/runs', { month: MONTH, orgUnitId: id('cn1') }).then((r) =>
      expect(r.status).toBe(409),
    );
    const line = ok.body.lines[0];
    await call('patch', 'hrhead', `/payroll/lines/${line.id}`, { deduction: 1 }).then((r) =>
      expect(r.status).toBe(409),
    );
    await call('post', 'hrhead', `/payroll/runs/${runId}/reopen`).expect(200);
    const o = await call('get', 'hrhead', `/finance/overview?month=${MONTH}`).expect(200);
    expect(o.body.payrollRuns.draft).toBe(1);
  });

  it('bảng lương ngoài phạm vi 404; kế toán xem được, hr_branch không có quyền lương', async () => {
    await call('post', 'hrhead', '/payroll/runs', { month: MONTH, orgUnitId: id('cn3') }).then((r) =>
      expect(r.status).toBe(404),
    );
    await call('get', 'acct', `/payroll/runs?month=${MONTH}`).then((r) => expect(r.status).toBe(200));
    await call('get', 'hr1', `/payroll/runs?month=${MONTH}`).then((r) => expect(r.status).toBe(403));
  });

  it('bảng lương kế toán: đơn vị chi, kênh chi, hồ sơ chi trả (số tài khoản mã hóa)', async () => {
    await call('post', 'hr1', '/pay-units', { code: 'CT', name: 'Công ty CT' }).then((r) =>
      expect(r.status).toBe(403),
    );
    const ct = await call('post', 'acct', '/pay-units', { code: 'CT', name: 'Công ty CT' }).expect(201);
    const sv = await call('post', 'acct', '/pay-units', { code: 'SVFB', name: 'Sao Vàng FB' }).expect(201);
    await call('post', 'acct', '/pay-units', { code: 'CT', name: 'Trùng' }).then((r) =>
      expect(r.status).toBe(409),
    );
    const ck2 = await call('post', 'acct', '/pay-channels', {
      code: 'CK2',
      name: 'CK 2',
      transferFee: 4400,
    }).expect(201);
    const ck5 = await call('post', 'acct', '/pay-channels', {
      code: 'CK5',
      name: 'CK 5',
      transferFee: 22000,
    }).expect(201);
    fx.ids.ct = ct.body.id;
    fx.ids.svfb = sv.body.id;
    fx.ids.ck2 = ck2.body.id;
    fx.ids.ck5 = ck5.body.id;

    await call('put', 'acct', `/employee-pay-profile/${id('e1')}`, {
      bankName: 'Vietinbank',
      account: '107 8888 9999',
      payUnitId: id('ct'),
      payChannelId: id('ck2'),
    }).expect(200);
    const prof = await call('get', 'acct', `/employee-pay-profile/${id('e1')}`).expect(200);
    expect(prof.body).toMatchObject({ bankName: 'Vietinbank', accountLast4: '9999', hasAccount: true });
    expect(JSON.stringify(prof.body)).not.toContain('10788889999');
    const raw = await fx.db.employeePayProfile.findUnique({ where: { employeeId: id('e1') } });
    expect(raw?.accountEnc).toBeTruthy();
    expect(raw?.accountEnc).not.toContain('9999');
    await call('put', 'hrhead', `/employee-pay-profile/${id('e4')}`, { bankName: 'X' }).then(
      (r) => expect(r.status).toBe(403), // nhân viên ngoài phạm vi
    );
  });

  it('tính lại giữ khoản trừ chi tiết, lấy đơn vị/kênh mặc định, tiền chuyển làm tròn nghìn', async () => {
    await call('post', 'hrhead', '/payroll/runs', { month: MONTH, orgUnitId: id('cn1') }).expect(200);
    const s = await call('get', 'acct', `/payroll-sheet?month=${MONTH}`).expect(200);
    const row = s.body.rows.find((r: { employeeId: string }) => r.employeeId === id('e1'));
    expect(row).toMatchObject({
      payUnitId: id('ct'),
      payChannelId: id('ck2'),
      bankName: 'Vietinbank',
      accountLast4: '9999',
    });
    expect(row.siteName).toBeTruthy();
    const net0 = row.net as number;

    await call('patch', 'acct', `/payroll-sheet/lines/${row.id}`, {
      extraPay: 250_000,
      deductionItems: { advance: 2_000_000, unionFee: 30_000, bogus: 5 },
      deductionNote: 'Tạm ứng kỳ 1',
    }).expect(200);
    const after = await call('get', 'acct', `/payroll-sheet?month=${MONTH}`).expect(200);
    const r1 = after.body.rows.find((r: { employeeId: string }) => r.employeeId === id('e1'));
    expect(r1.deductionItems).toEqual({ advance: 2_000_000, unionFee: 30_000 });
    expect(r1.deduction).toBe(2_030_000);
    expect(r1.net).toBe(net0 + (row.deduction as number) + 250_000 - 2_030_000); // khoản trừ cũ bị thay bằng chi tiết mới
    expect(r1.payAmount).toBe(Math.round(r1.net / 1000) * 1000);

    // tính lại: khoản trừ và thu nhập khác còn nguyên
    await call('post', 'hrhead', '/payroll/runs', { month: MONTH, orgUnitId: id('cn1') }).expect(200);
    const again = await call('get', 'acct', `/payroll-sheet?month=${MONTH}`).expect(200);
    const r2 = again.body.rows.find((r: { employeeId: string }) => r.employeeId === id('e1'));
    expect(r2).toMatchObject({
      deduction: 2_030_000,
      extraPay: 250_000,
      net: r1.net,
      payAmount: r1.payAmount,
    });
  });

  it('kế hoạch chi: gom theo đơn vị × kênh, phí theo kênh, dòng chưa gán hiện riêng; gán hàng loạt', async () => {
    const s = await call('get', 'acct', `/payroll-sheet?month=${MONTH}`).expect(200);
    const lines = s.body.rows as { id: string; employeeId: string; payAmount: number }[];
    const paid = lines.filter((r) => r.payAmount > 0);
    expect(paid.length).toBeGreaterThanOrEqual(1);
    const e1 = lines.find((r) => r.employeeId === id('e1'))!;
    const others = paid.filter((r) => r.employeeId !== id('e1'));
    const plan1 = await call('get', 'acct', `/payroll-sheet/payout?month=${MONTH}`).expect(200);
    const g1 = plan1.body.groups.find((g: { payUnitId: string | null }) => g.payUnitId === id('ct'));
    expect(g1).toMatchObject({ transfers: 1, amount: e1.payAmount, fee: 4400, payChannelCode: 'CK2' });
    expect(plan1.body.totals.unassigned).toBe(others.length);

    if (others.length) {
      await call('post', 'acct', '/payroll-sheet/assign', {
        lineIds: others.map((o) => o.id),
        payUnitId: id('svfb'),
        payChannelId: id('ck5'),
        saveAsDefault: true,
      }).expect(200);
      const plan2 = await call('get', 'acct', `/payroll-sheet/payout?month=${MONTH}`).expect(200);
      const g2 = plan2.body.groups.find((g: { payUnitId: string | null }) => g.payUnitId === id('svfb'));
      expect(g2).toMatchObject({ transfers: others.length, fee: 22000 * others.length });
      expect(plan2.body.totals.unassigned).toBe(0);
      const def = await fx.db.employeePayProfile.findUnique({ where: { employeeId: others[0]!.employeeId } });
      expect(def?.payChannelId).toBe(id('ck5'));
    }
    await call('post', 'acct', '/payroll-sheet/assign', { lineIds: [e1.id] }).then((r) =>
      expect(r.status).toBe(400),
    );
  });

  it('xuất Excel theo mẫu kế toán: chỉ người có payroll.write; có nhật ký', async () => {
    await call('get', 'lead', `/payroll-sheet/export?month=${MONTH}`).then((r) => expect(r.status).toBe(403));
    const r = await request(app.getHttpServer())
      .get(`/payroll-sheet/export?month=${MONTH}`)
      .set({ Authorization: `Bearer ${tokens.get('acct')}` })
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(r.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Bảng lương', 'KH chi lương']);
    const ws = wb.getWorksheet('Bảng lương')!;
    const text = JSON.stringify(ws.getSheetValues());
    expect(text).toContain('001090000001'); // CCCD
    expect(text).toContain('10788889999'); // số tài khoản giải mã cho kế toán
    const log = await fx.db.auditLog.count({ where: { action: 'payroll.export_sheet' } });
    expect(log).toBeGreaterThan(0);
  });

  it('nhập hồ sơ chi trả từ bảng lương Excel của kế toán: xem trước rồi ghi, khớp theo CCCD', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Bảng lương');
    ws.addRow([]);
    ws.addRow(['STT', 'CCCD', 'TK Vietinbank', 'CN NGÂN HÀNG', 'HỌ VÀ TÊN', 'Mục tiêu', 'Kênh']);
    ws.addRow([1, '001090000002', 107111122223333, null, 'TRAN THI BINH', 'MT A', 'CK5']);
    ws.addRow([2, '001090000003', 5550001, 'VCB', 'LE VAN CUONG', 'MT B', 'TM']);
    ws.addRow([3, '999999999999', 1, null, 'KHONG CO', 'MT C', 'CK1']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const post = async (apply: string) => {
      const login = tokens.get('acct');
      return request(app.getHttpServer())
        .post(`/payroll-sheet/import-profiles?apply=${apply}`)
        .set({ Authorization: `Bearer ${login}`, 'Content-Type': XLSX_MIME })
        .send(buf);
    };
    const prev = await post('0');
    expect(prev.status, JSON.stringify(prev.body)).toBe(200);
    expect(prev.body).toMatchObject({ applied: false, rows: 3, matched: 2, notFound: 1 });
    expect(await fx.db.employeePayProfile.findUnique({ where: { employeeId: id('e2') } })).toBeNull();
    const done = await post('1');
    expect(done.body).toMatchObject({ applied: true, updated: 2 });
    const p = await fx.db.employeePayProfile.findUnique({ where: { employeeId: id('e2') } });
    expect(p).toMatchObject({ accountLast4: '3333', bankName: 'Vietinbank', payChannelId: id('ck5') });
    const p3 = await fx.db.employeePayProfile.findUnique({ where: { employeeId: id('e3') } });
    expect(p3).toMatchObject({ accountLast4: '0001', bankName: 'VCB' });
  });
});
