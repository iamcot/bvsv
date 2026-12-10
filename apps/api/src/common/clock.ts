import { Injectable } from '@nestjs/common';

/** Giờ máy chủ: nguồn sự thật cho chấm công. Tách ra để test chỉnh giờ được. */
@Injectable()
export class Clock {
  now(): Date {
    return new Date();
  }
}
