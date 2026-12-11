import { Module } from '@nestjs/common';
import { DelegationsService } from './delegations.service.js';
import { GovernanceController } from './governance.controller.js';
import { LogsService } from './logs.service.js';
import { RulesService } from './rules.service.js';

@Module({
  controllers: [GovernanceController],
  providers: [RulesService, DelegationsService, LogsService],
})
export class GovernanceModule {}
