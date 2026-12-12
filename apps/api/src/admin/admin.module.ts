import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller.js';
import { BackupService } from './backup.service.js';
import { DataExportService } from './data-export.service.js';
import { TestResetService } from './test-reset.service.js';
import { ScopeOverviewService } from './scope-overview.service.js';

@Module({
  controllers: [AdminController],
  providers: [ScopeOverviewService, DataExportService, BackupService, TestResetService],
})
export class AdminModule {}
