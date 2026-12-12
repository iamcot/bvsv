import { Module } from '@nestjs/common';
import { ContractsController } from './contracts.controller.js';
import { ContractReportsService } from './contract-reports.service.js';
import { ContractImportService } from './contract-import.service.js';
import { ContractsService } from './contracts.service.js';

@Module({ controllers: [ContractsController], providers: [ContractsService, ContractReportsService, ContractImportService] })
export class ContractsModule {}
