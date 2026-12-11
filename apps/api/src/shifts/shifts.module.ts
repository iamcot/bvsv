import { Module } from '@nestjs/common';
import { HolidaysController } from './holidays.controller.js';
import { ShiftsController } from './shifts.controller.js';

@Module({ controllers: [ShiftsController, HolidaysController] })
export class ShiftsModule {}
