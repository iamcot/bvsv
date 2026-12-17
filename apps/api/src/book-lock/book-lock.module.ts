import { Global, Module } from '@nestjs/common';
import { BookLockController } from './book-lock.controller.js';
import { BookLockService } from './book-lock.service.js';

@Global()
@Module({
  controllers: [BookLockController],
  providers: [BookLockService],
  exports: [BookLockService],
})
export class BookLockModule {}
