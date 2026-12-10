import { Global, Module } from '@nestjs/common';
import { Clock } from '../common/clock.js';
import { createStorage, STORAGE } from './storage.js';
import { UploadsController } from './uploads.controller.js';

@Global()
@Module({
  controllers: [UploadsController],
  providers: [{ provide: STORAGE, useFactory: () => createStorage() }, Clock],
  exports: [STORAGE, Clock],
})
export class StorageModule {}
