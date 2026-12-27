import { GeoModule } from '../geo/geo.module.js';
import { Module } from '@nestjs/common';
import { StaffAttendanceController } from '../staff-attendance/staff-attendance.controller.js';
import { StaffAttendanceService } from '../staff-attendance/staff-attendance.service.js';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';
import { BoardService } from './board.service.js';
import { DayService } from './day.service.js';
import { FaceReviewService } from './face-review.service.js';
import { FaceService } from './face.service.js';
import { ShiftOpsService } from './shift-ops.service.js';

@Module({
  imports: [GeoModule],
  controllers: [AttendanceController, StaffAttendanceController],
  providers: [
    AttendanceService,
    BoardService,
    DayService,
    ShiftOpsService,
    FaceService,
    FaceReviewService,
    StaffAttendanceService,
  ],
  exports: [DayService],
})
export class AttendanceModule {}
