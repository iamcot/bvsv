import { Module } from '@nestjs/common';
import { PayrollModule } from '../payroll/payroll.module.js';
import { ExtraReportsService } from './extra-reports.service.js';
import { ReportTablesController } from './report-tables.controller.js';
import { ReportTablesService } from './report-tables.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [PayrollModule],
  controllers: [ReportsController, ReportTablesController],
  providers: [ReportsService, ExtraReportsService, ReportTablesService],
})
export class ReportsModule {}
