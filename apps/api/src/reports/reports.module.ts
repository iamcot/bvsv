import { Module } from '@nestjs/common';
import { ExtraReportsService } from './extra-reports.service.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({ controllers: [ReportsController], providers: [ReportsService, ExtraReportsService] })
export class ReportsModule {}
