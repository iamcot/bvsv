import { Module } from '@nestjs/common';
import { FinanceService } from './finance.service.js';
import { PayrollController } from './payroll.controller.js';
import { PayrollSheetService } from './payroll-sheet.service.js';
import { PayrollService } from './payroll.service.js';

@Module({
  controllers: [PayrollController],
  providers: [PayrollService, FinanceService, PayrollSheetService],
  exports: [FinanceService],
})
export class PayrollModule {}
