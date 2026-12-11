import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';
import { BoardService } from './board.service.js';
import { DayService } from './day.service.js';
import { ShiftOpsService } from './shift-ops.service.js';

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, BoardService, DayService, ShiftOpsService],
  exports: [DayService],
})
export class AttendanceModule {}
