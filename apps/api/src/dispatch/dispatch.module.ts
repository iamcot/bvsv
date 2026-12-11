import { Module } from '@nestjs/common';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';
import { DispatchLetterService } from './letter.service.js';

@Module({
  controllers: [DispatchController],
  providers: [DispatchService, DispatchLetterService],
  exports: [DispatchService],
})
export class DispatchModule {}
