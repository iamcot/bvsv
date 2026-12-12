import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { CertificatesController } from './certificates.controller.js';
import { CertificatesService } from './certificates.service.js';
import { SafetyTrainingService } from './safety-training.service.js';

@Module({
  imports: [DispatchModule],
  controllers: [CertificatesController],
  providers: [CertificatesService, SafetyTrainingService],
})
export class CertificatesModule {}
