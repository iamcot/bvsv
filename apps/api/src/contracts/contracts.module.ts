import { Module } from '@nestjs/common';
import { AcceptanceController } from './acceptance.controller.js';
import { AcceptanceService } from './acceptance.service.js';
import { ContractImportService } from './contract-import.service.js';
import { ContractReportsService } from './contract-reports.service.js';
import { ContractsController } from './contracts.controller.js';
import { ContractsService } from './contracts.service.js';

@Module({
  controllers: [ContractsController, AcceptanceController],
  providers: [ContractsService, ContractReportsService, ContractImportService, AcceptanceService],
})
export class ContractsModule {}
