import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { sendXlsx } from '../common/xlsx.js';
import { dateStr } from '../common/http.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { FinanceService, monthsBetween } from './finance.service.js';
import { payrollSheetToXlsx, payrollToXlsx, type ExportLine } from './payroll-export.js';
import { PayrollSheetService } from './payroll-sheet.service.js';
import { PayrollService, monthOf } from './payroll.service.js';
import { ExcludeTestData } from '../test-sites/exclude-test.js';

const id = z.string().length(36);
const text = (n: number) => z.string().trim().max(n);
const money = z.number().int().min(0).max(1_000_000_000_000);
const month = z.string().transform(monthOf);

const rateFields = {
  name: text(150).min(1),
  basis: z.enum(['monthly', 'hourly']),
  amount: money,
  standardHours: z.number().min(1).max(744).default(208),
  nightPercent: z.number().min(0).max(500).default(30),
  overtimePercent: z.number().min(0).max(1000).default(150),
  note: text(300).nullable().optional(),
};
const rateCreate = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_.-]+$/, 'Mã chỉ gồm chữ không dấu, số, - _ .'),
  ...rateFields,
});
const rateUpdate = z.object({ ...rateFields, isActive: z.boolean() }).partial();

const wageSet = z.object({
  employeeId: id,
  wageRateId: id,
  amountOverride: money.nullable().optional(),
  insured: z.boolean().optional(),
  fromDate: dateStr,
  note: text(300).nullable().optional(),
});
const allowanceCreate = z.object({
  employeeId: id,
  name: text(100).min(1),
  amount: money,
  fromDate: dateStr,
  toDate: dateStr.nullable().optional(),
  note: text(300).nullable().optional(),
});
const allowanceUpdate = z
  .object({ name: text(100).min(1), amount: money, toDate: dateStr.nullable(), note: text(300).nullable() })
  .partial();
const empQuery = z.object({ employeeId: id.optional(), orgUnitId: id.optional() });
const monthQuery = z.object({ month, orgUnitId: id.optional() });
const costCreate = z.object({
  siteId: id,
  month,
  category: z.enum(['equipment', 'management', 'other']),
  amount: money,
  note: text(300).nullable().optional(),
});
const costUpdate = z
  .object({
    category: z.enum(['equipment', 'management', 'other']),
    amount: money,
    note: text(300).nullable(),
  })
  .partial();
const finQuery = z.object({
  month,
  orgUnitId: id.optional(),
  customerId: id.optional(),
  siteId: id.optional(),
});
const code = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_.-]+$/, 'Mã chỉ gồm chữ không dấu, số, - _ .');
const unitCreate = z.object({
  code,
  name: text(150).min(1),
  note: text(300).nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});
const unitUpdate = z
  .object({
    name: text(150).min(1),
    note: text(300).nullable(),
    sortOrder: z.number().int().min(0).max(9999),
    isActive: z.boolean(),
  })
  .partial();
const channelCreate = unitCreate.extend({ transferFee: money.default(0) });
const channelUpdate = unitUpdate.extend({ transferFee: money.optional() }).partial();
const profileBody = z.object({
  bankName: text(100).nullable().optional(),
  bankBranch: text(150).nullable().optional(),
  account: z
    .string()
    .trim()
    .regex(/^[0-9 ]{0,30}$/, 'Số tài khoản chỉ gồm chữ số')
    .nullable()
    .optional(),
  insuredWage: money.nullable().optional(),
  payUnitId: id.nullable().optional(),
  payChannelId: id.nullable().optional(),
});
const lineUpdate = z.object({
  extraPay: money.optional(),
  deductionItems: z.record(z.string(), z.number().int().min(0).max(1_000_000_000)).optional(),
  deductionNote: text(300).nullable().optional(),
});
const assignBody = z.object({
  lineIds: z.array(id).min(1).max(2000),
  payUnitId: id.nullable().optional(),
  payChannelId: id.nullable().optional(),
  saveAsDefault: z.boolean().optional(),
});
const finRange = z.object({
  from: dateStr,
  to: dateStr,
  orgUnitId: id.optional(),
  customerId: id.optional(),
  siteId: id.optional(),
});

/** Danh mục mức lương, mức lương/phụ cấp nhân viên, công tính lương, bảng lương ước tính. Đọc: `payroll.read`; ghi, duyệt: `payroll.write`. */
@ExcludeTestData()
@Controller()
export class PayrollController {
  constructor(
    private readonly svc: PayrollService,
    private readonly fin: FinanceService,
    private readonly sheetSvc: PayrollSheetService,
  ) {}

  @Get('wage-rates')
  @RequirePermissions('payroll.read')
  rates() {
    return this.svc.listRates();
  }
  @Post('wage-rates')
  @RequirePermissions('payroll.write')
  createRate(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createRate(a, rateCreate.parse(b), r.ip);
  }
  @Patch('wage-rates/:id')
  @RequirePermissions('payroll.write')
  updateRate(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.updateRate(a, i, rateUpdate.parse(b), r.ip);
  }

  @Get('employee-wages')
  @RequirePermissions('payroll.read')
  wages(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listEmployeeWages(a, empQuery.parse(q));
  }
  @Post('employee-wages')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  setWage(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.setEmployeeWage(a, wageSet.parse(b), r.ip);
  }

  @Get('employee-allowances')
  @RequirePermissions('payroll.read')
  allowances(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listAllowances(a, empQuery.parse(q));
  }
  @Post('employee-allowances')
  @RequirePermissions('payroll.write')
  createAllowance(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.createAllowance(a, allowanceCreate.parse(b), r.ip);
  }
  @Patch('employee-allowances/:id')
  @RequirePermissions('payroll.write')
  updateAllowance(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.svc.updateAllowance(a, i, allowanceUpdate.parse(b), r.ip);
  }
  @Delete('employee-allowances/:id')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  removeAllowance(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.removeAllowance(a, i, r.ip);
  }

  @Get('payroll/timesheet')
  @RequirePermissions('payroll.read')
  timesheet(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.timesheet(a, monthQuery.parse(q));
  }

  @Get('payroll/runs')
  @RequirePermissions('payroll.read')
  runs(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.svc.listRuns(a, z.object({ month }).parse(q));
  }
  @Post('payroll/runs')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  compute(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    const body = z.object({ month, orgUnitId: id }).parse(b);
    return this.svc.compute(a, body, r.ip);
  }
  @Post('payroll/runs/compute-all')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  computeAll(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.computeAll(a, z.object({ month }).parse(b).month, r.ip);
  }
  /** Khai báo trước `runs/:id`. Dữ liệu cho kế toán: mọi bảng lương của tháng trong phạm vi (nháp đánh dấu rõ). */
  @Get('payroll/export')
  @RequirePermissions('payroll.read')
  async exportAll(@Auth() a: AuthContext, @Query() q: unknown, @Res({ passthrough: true }) res: Response) {
    const { month: m, orgUnitId } = monthQuery.parse(q);
    const runs = (await this.svc.listRuns(a, { month: m })).filter(
      (r) => !orgUnitId || r.orgUnitId === orgUnitId,
    );
    const lines: ExportLine[] = [];
    for (const r of runs) {
      const d = await this.svc.get(a, r.id);
      for (const l of d.lines)
        lines.push({
          unit: d.orgUnit?.name ?? '',
          code: l.employeeCode,
          name: l.employeeName,
          basis: l.basis === 'monthly' ? 'Tháng' : 'Giờ',
          rateAmount: l.rateAmount,
          workDays: l.workDays,
          workedHours: l.workedHours,
          nightHours: l.nightHours,
          holidayExtraHours: l.holidayExtraHours,
          basePay: l.basePay,
          overtimePay: l.overtimePay,
          nightPay: l.nightPay,
          holidayPay: l.holidayPay,
          allowance: l.allowance,
          gross: l.gross,
          employeeInsurance: l.employeeInsurance,
          deduction: l.deduction,
          deductionNote: l.deductionNote,
          net: l.net,
          employerInsurance: l.employerInsurance,
          status: d.status === 'approved' ? 'Đã duyệt' : 'Nháp',
          note: l.warnings.join('; '),
        });
    }
    const sites = (await this.fin.bySite(a, [m], { orgUnitId })).map((s) => ({
      siteCode: s.siteCode,
      siteName: s.siteName,
      customerName: s.customerName,
      revenue: s.revenue,
      costs: s.costs,
      cost: s.cost,
      profit: s.profit,
      margin: s.margin,
    }));
    return new StreamableFile(
      sendXlsx(res, `du-lieu-tinh-luong-${m}.xlsx`, await payrollToXlsx(m, lines, sites)),
    );
  }
  @Get('payroll/runs/:id')
  @RequirePermissions('payroll.read')
  run(@Auth() a: AuthContext, @Param('id') i: string) {
    return this.svc.get(a, i);
  }
  @Patch('payroll/lines/:id')
  @RequirePermissions('payroll.write')
  deduction(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.svc.setDeduction(
      a,
      i,
      z.object({ deduction: money, deductionNote: text(300).nullable().optional() }).parse(b),
      r.ip,
    );
  }
  @Post('payroll/runs/:id/approve')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  approve(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.approve(a, i, r.ip);
  }
  @Post('payroll/runs/:id/reopen')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  reopen(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.svc.reopen(a, i, r.ip);
  }

  // ---- chi phí và doanh thu ----
  @Get('site-costs')
  @RequirePermissions('payroll.read')
  costs(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.fin.listCosts(a, z.object({ month, siteId: id.optional() }).parse(q));
  }
  @Post('site-costs')
  @RequirePermissions('payroll.write')
  createCost(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.fin.createCost(a, costCreate.parse(b), r.ip);
  }
  @Patch('site-costs/:id')
  @RequirePermissions('payroll.write')
  updateCost(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.fin.updateCost(a, i, costUpdate.parse(b), r.ip);
  }
  @Delete('site-costs/:id')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  removeCost(@Auth() a: AuthContext, @Param('id') i: string, @Req() r: AuthedRequest) {
    return this.fin.removeCost(a, i, r.ip);
  }

  @Get('office-costs')
  @RequirePermissions('payroll.read')
  office(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.fin.listOffice(a, z.object({ month }).parse(q).month);
  }
  @Put('office-costs')
  @RequirePermissions('payroll.write')
  setOffice(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.fin.setOffice(
      a,
      z.object({ orgUnitId: id, month, amount: money, note: text(300).nullable().optional() }).parse(b),
      r.ip,
    );
  }

  @Get('finance/settings')
  @RequirePermissions('payroll.read')
  settings() {
    return this.fin.getSettings();
  }
  @Patch('finance/settings')
  @RequirePermissions('payroll.write')
  setSettings(@Body() b: unknown, @Auth() a: AuthContext, @Req() r: AuthedRequest) {
    return this.fin.setSettings(a, z.object({ managementPerGuard: money }).parse(b), r.ip);
  }

  /** Doanh thu, chi phí 5 nhóm và lợi nhuận theo mục tiêu trong tháng. */
  @Get('finance/overview')
  @RequirePermissions('payroll.read')
  overview(@Auth() a: AuthContext, @Query() q: unknown) {
    const { month: m, ...f } = finQuery.parse(q);
    return this.fin.overview(a, m, f);
  }
  /** Hiệu quả theo hợp đồng trong khoảng ngày (cộng dồn các tháng chạm khoảng). */
  @Get('finance/contracts')
  @RequirePermissions('payroll.read')
  contracts(@Auth() a: AuthContext, @Query() q: unknown) {
    const { from, to, ...f } = finRange.parse(q);
    return this.fin.byContract(a, monthsBetween(from, to), f);
  }

  // ---- bảng lương theo mẫu kế toán (C7) ----
  @Get('pay-units')
  @RequirePermissions('payroll.read')
  payUnits() {
    return this.sheetSvc.listUnits();
  }
  @Post('pay-units')
  @RequirePermissions('payroll.write')
  createPayUnit(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sheetSvc.createUnit(a, unitCreate.parse(b), r.ip);
  }
  @Patch('pay-units/:id')
  @RequirePermissions('payroll.write')
  updatePayUnit(@Auth() a: AuthContext, @Param('id') i: string, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sheetSvc.updateUnit(a, i, unitUpdate.parse(b), r.ip);
  }
  @Get('pay-channels')
  @RequirePermissions('payroll.read')
  payChannels() {
    return this.sheetSvc.listChannels();
  }
  @Post('pay-channels')
  @RequirePermissions('payroll.write')
  createPayChannel(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sheetSvc.createChannel(a, channelCreate.parse(b), r.ip);
  }
  @Patch('pay-channels/:id')
  @RequirePermissions('payroll.write')
  updatePayChannel(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.sheetSvc.updateChannel(a, i, channelUpdate.parse(b), r.ip);
  }

  @Get('employee-pay-profile/:employeeId')
  @RequirePermissions('payroll.read')
  payProfile(@Auth() a: AuthContext, @Param('employeeId') e: string) {
    return this.sheetSvc.getProfile(a, e);
  }
  @Put('employee-pay-profile/:employeeId')
  @RequirePermissions('payroll.write')
  setPayProfile(
    @Auth() a: AuthContext,
    @Param('employeeId') e: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.sheetSvc.setProfile(a, e, profileBody.parse(b), r.ip);
  }
  /** Nhập hồ sơ chi trả (tài khoản, ngân hàng, kênh chi) từ bảng lương Excel của kế toán; khớp theo CCCD. Mặc định chỉ xem trước, `apply=1` mới ghi. */
  @Post('payroll-sheet/import-profiles')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  importProfiles(
    @Auth() a: AuthContext,
    @Query() q: unknown,
    @Body() body: unknown,
    @Req() r: AuthedRequest,
  ) {
    const { apply } = z.object({ apply: z.enum(['0', '1']).default('0') }).parse(q);
    if (!Buffer.isBuffer(body) || body.length === 0)
      throw new BadRequestException('Thiếu file Excel (.xlsx)');
    return this.sheetSvc.importProfiles(a, body, apply === '1', r.ip);
  }

  @Get('payroll-sheet')
  @RequirePermissions('payroll.read')
  sheet(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.sheetSvc.sheet(a, monthQuery.parse(q));
  }
  @Get('payroll-sheet/payout')
  @RequirePermissions('payroll.read')
  payout(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.sheetSvc.payout(a, monthQuery.parse(q));
  }
  @Get('payroll-sheet/export')
  @RequirePermissions('payroll.write')
  async exportSheet(
    @Auth() a: AuthContext,
    @Query() q: unknown,
    @Req() r: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = monthQuery.parse(q);
    const data = await this.sheetSvc.exportData(a, f, r.ip);
    return new StreamableFile(
      sendXlsx(res, `bang-luong-ke-toan-${f.month}.xlsx`, await payrollSheetToXlsx(data)),
    );
  }
  @Post('payroll-sheet/assign')
  @HttpCode(200)
  @RequirePermissions('payroll.write')
  assign(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.sheetSvc.assign(a, assignBody.parse(b), r.ip);
  }
  @Patch('payroll-sheet/lines/:id')
  @RequirePermissions('payroll.write')
  updateSheetLine(
    @Auth() a: AuthContext,
    @Param('id') i: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.sheetSvc.updateLine(a, i, lineUpdate.parse(b), r.ip);
  }
}
