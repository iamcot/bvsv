import { Module } from '@nestjs/common';
import { DispatchController } from './dispatch.controller.js';
import { DispatchService } from './dispatch.service.js';
import { DispatchLetterService } from './letter.service.js';
import { StandardsController } from './standards.controller.js';
import { StandardsService } from './standards.service.js';

@Module({
  controllers: [DispatchController, StandardsController],
  providers: [DispatchService, DispatchLetterService, StandardsService],
  exports: [DispatchService, StandardsService],
})
export class DispatchModule {}
