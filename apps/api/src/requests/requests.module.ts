import { Module } from '@nestjs/common';
import { RequestsController } from './requests.controller.js';
import { RequestsService } from './requests.service.js';
import { StaffService } from './staff.service.js';

@Module({ controllers: [RequestsController], providers: [RequestsService, StaffService] })
export class RequestsModule {}
