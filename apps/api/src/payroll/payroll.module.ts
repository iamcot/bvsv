import { Module } from '@nestjs/common';
import { FinanceService } from './finance.service.js';
import { PayrollController } from './payroll.controller.js';
import { PayrollService } from './payroll.service.js';

@Module({
  controllers: [PayrollController],
  providers: [PayrollService, FinanceService],
  exports: [FinanceService],
})
export class PayrollModule {}
