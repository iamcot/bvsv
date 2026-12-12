import { Module } from '@nestjs/common';
import { AcceptanceController } from './acceptance.controller.js';
import { AcceptanceService } from './acceptance.service.js';
import { ContractImportService } from './contract-import.service.js';
import { ContractReportsService } from './contract-reports.service.js';
import { ContractsController } from './contracts.controller.js';
import { ReceivablesController } from './receivables.controller.js';
import { ReceivablesService } from './receivables.service.js';
import { ContractDocumentsController } from './contract-documents.controller.js';
import { ContractDocumentsService } from './contract-documents.service.js';
import { ContractsService } from './contracts.service.js';

@Module({
  controllers: [
    ContractsController,
    AcceptanceController,
    ReceivablesController,
    ContractDocumentsController,
  ],
  providers: [
    ContractsService,
    ContractReportsService,
    ContractImportService,
    AcceptanceService,
    ReceivablesService,
    ContractDocumentsService,
  ],
})
export class ContractsModule {}
