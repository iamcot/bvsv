import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { ReplacementsController } from './replacements.controller.js';
import { ReplacementsService } from './replacements.service.js';

@Module({
  imports: [DispatchModule],
  controllers: [ReplacementsController],
  providers: [ReplacementsService],
})
export class ReplacementsModule {}
