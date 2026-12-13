import { Module } from '@nestjs/common';
import { CustomerTreeController } from './customer-tree.controller.js';
import { CustomerTreeDeleteService } from './customer-tree-delete.service.js';
import { CustomerTreeService } from './customer-tree.service.js';
import { RequirementsController } from './requirements.controller.js';
import { SitesController } from './sites.controller.js';
import { SitesService } from './sites.service.js';

@Module({
  controllers: [SitesController, RequirementsController, CustomerTreeController],
  providers: [SitesService, CustomerTreeService, CustomerTreeDeleteService],
})
export class SitesModule {}
