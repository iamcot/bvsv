import {
  BadRequestException,
  Body,
  ForbiddenException,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { pageSchema } from '../common/http.js';
import { sendXlsx } from '../common/xlsx.js';
import { hasPermission } from '@bvsv/shared';
import type { AuthContext } from '../scope/auth-context.service.js';
import { BackupService } from './backup.service.js';
import { TestResetService } from './test-reset.service.js';
import { TestSitesService } from './test-sites.service.js';
import {
  DataExportService,
  EXPORT_KINDS,
  EXPORT_LABEL,
  EXPORT_PERMISSION,
  type ExportKind,
} from './data-export.service.js';
import { ScopeOverviewService } from './scope-overview.service.js';

const overviewQuery = pageSchema.extend({ q: z.string().trim().max(100).optional() });
const viewersQuery = z
  .object({ siteId: z.string().length(36).optional(), unitId: z.string().length(36).optional() })
  .refine((v) => Boolean(v.siteId) !== Boolean(v.unitId), 'Chọn một mục tiêu hoặc một đơn vị');

/** Quản trị hệ thống: phạm vi dữ liệu, xuất Excel chung, sao lưu. */
@Controller('admin')
export class AdminController {
  constructor(
    private readonly scope: ScopeOverviewService,
    private readonly exports: DataExportService,
    private readonly backups: BackupService,
    private readonly testReset: TestResetService,
    private readonly testSites: TestSitesService,
  ) {}

  @Get('scope/users')
  @RequirePermissions('users.read')
  scopeUsers(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.scope.users(a, overviewQuery.parse(q));
  }
  @Get('scope/users/:id')
  @RequirePermissions('users.read')
  scopeUser(@Auth() a: AuthContext, @Param('id') id: string) {
    return this.scope.userDetail(a, id);
  }
  @Get('scope/viewers')
  @RequirePermissions('users.read')
  viewers(@Auth() a: AuthContext, @Query() q: unknown) {
    return this.scope.viewers(a, viewersQuery.parse(q));
  }
  @Get('scope/pick')
  @RequirePermissions('users.read')
  pick(@Auth() a: AuthContext, @Query('q') q = '') {
    return this.scope.pickers(a, String(q).slice(0, 100));
  }

  /** Danh mục xuất được với quyền hiện có của người gọi. */
  @Get('export')
  exportKinds(@Auth() a: AuthContext) {
    return EXPORT_KINDS.filter((k) => hasPermission(a.permissions, EXPORT_PERMISSION[k])).map((k) => ({
      kind: k,
      label: EXPORT_LABEL[k],
    }));
  }
  @Get('export/:kind')
  async exportKind(
    @Auth() a: AuthContext,
    @Param('kind') kind: string,
    @Res({ passthrough: true }) res: Response,
    @Req() r: AuthedRequest,
  ) {
    if (!(EXPORT_KINDS as readonly string[]).includes(kind))
      throw new BadRequestException('Danh mục không hợp lệ');
    const k = kind as ExportKind;
    if (!hasPermission(a.permissions, EXPORT_PERMISSION[k]))
      throw new ForbiddenException('Bạn không có quyền xuất danh mục này');
    const out = await this.exports.export(k, a.scope, a.user.id, r.ip);
    return new StreamableFile(sendXlsx(res, out.filename, out.buffer));
  }

  @Get('backups')
  @RequirePermissions('backup.manage')
  async backupList() {
    return { status: await this.backups.status(), items: await this.backups.list(100) };
  }
  @Post('backups/run')
  @HttpCode(202)
  @RequirePermissions('backup.manage')
  runBackup(@Auth() a: AuthContext, @Req() r: AuthedRequest) {
    return this.backups.run(a.user.id, r.ip);
  }
  @Post('backups/:name/verify')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  verifyBackup(@Param('name') name: string) {
    return this.backups.verify(name);
  }

  /** Dọn dữ liệu thử (chấm công trở lên): số dòng sẽ xóa. Chỉ quản trị, và chỉ chạy được khi bật ALLOW_TEST_RESET. */
  @Get('test-reset')
  @RequirePermissions('backup.manage')
  testResetStatus() {
    return this.testReset.status();
  }
  @Post('test-reset')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  runTestReset(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.testReset.reset(a.user.id, z.object({ confirm: z.string() }).parse(b).confirm, r.ip);
  }

  /** Mục tiêu thử: danh sách + số dòng dữ liệu thử còn lại. Chỉ quản trị hệ thống. */
  @Get('test-sites')
  @RequirePermissions('backup.manage')
  testSiteList() {
    return this.testSites.list();
  }
  @Post('test-sites/:id/enable')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  enableTestSite(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.testSites.enable(a.user.id, id, r.ip);
  }
  @Post('test-sites/:id/disable')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  disableTestSite(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.testSites.disable(a.user.id, id, r.ip);
  }
  @Post('test-sites/:id/purge')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  purgeTestSite(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.testSites.purge(a.user.id, id, z.object({ confirm: z.string() }).parse(b).confirm, r.ip);
  }

  /** Nhân viên thử: dữ liệu của người này xóa được một nút, loại khỏi bảng lương. */
  @Get('test-employees')
  @RequirePermissions('backup.manage')
  testEmployeeList() {
    return this.testSites.listEmployees();
  }
  @Post('test-employees/:id/enable')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  enableTestEmployee(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.testSites.enableEmployee(a.user.id, id, r.ip);
  }
  @Post('test-employees/:id/disable')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  disableTestEmployee(@Auth() a: AuthContext, @Param('id') id: string, @Req() r: AuthedRequest) {
    return this.testSites.disableEmployee(a.user.id, id, r.ip);
  }
  @Post('test-employees/:id/purge')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  purgeTestEmployee(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() r: AuthedRequest,
  ) {
    return this.testSites.purgeEmployee(
      a.user.id,
      id,
      z.object({ confirm: z.string() }).parse(b).confirm,
      r.ip,
    );
  }

  /** Một nút xóa toàn bộ dữ liệu thử (mọi mục tiêu thử và nhân viên thử). */
  @Post('test-data/purge')
  @HttpCode(200)
  @RequirePermissions('backup.manage')
  purgeAllTestData(@Auth() a: AuthContext, @Body() b: unknown, @Req() r: AuthedRequest) {
    return this.testSites.purgeAll(a.user.id, z.object({ confirm: z.string() }).parse(b).confirm, r.ip);
  }
}
