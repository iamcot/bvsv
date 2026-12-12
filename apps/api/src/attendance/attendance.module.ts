import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller.js';
import { AttendanceService } from './attendance.service.js';
import { BoardService } from './board.service.js';
import { DayService } from './day.service.js';
import { FaceReviewService } from './face-review.service.js';
import { FaceService } from './face.service.js';
import { ShiftOpsService } from './shift-ops.service.js';

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService, BoardService, DayService, ShiftOpsService, FaceService, FaceReviewService],
  exports: [DayService],
})
export class AttendanceModule {}
