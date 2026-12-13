import { Module } from '@nestjs/common';
import { CustomerTreeController } from './customer-tree.controller.js';
import { CustomerTreeService } from './customer-tree.service.js';
import { RequirementsController } from './requirements.controller.js';
import { SitesController } from './sites.controller.js';
import { SitesService } from './sites.service.js';

@Module({
  controllers: [SitesController, RequirementsController, CustomerTreeController],
  providers: [SitesService, CustomerTreeService],
})
export class SitesModule {}
