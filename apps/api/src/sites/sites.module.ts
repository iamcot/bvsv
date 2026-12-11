import { Module } from '@nestjs/common';
import { RequirementsController } from './requirements.controller.js';
import { SitesController } from './sites.controller.js';
import { SitesService } from './sites.service.js';

@Module({ controllers: [SitesController, RequirementsController], providers: [SitesService] })
export class SitesModule {}
