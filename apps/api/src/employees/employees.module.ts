import { Module } from '@nestjs/common';
import { EmployeesController } from './employees.controller.js';
import { EmployeesService } from './employees.service.js';
import { HrService } from './hr.service.js';

@Module({ controllers: [EmployeesController], providers: [EmployeesService, HrService] })
export class EmployeesModule {}
