import { Injectable } from '@nestjs/common';
import { recomputeDay, toTimes, type Tx } from '@bvsv/core';

export { toTimes, type Tx };

/** Mỏng: logic tính công ngày nằm ở `@bvsv/core` để worker dùng chung (khóa công tự động). */
@Injectable()
export class DayService {
  recompute(tx: Tx, rosterEntryId: string, now: Date): Promise<void> {
    return recomputeDay(tx, rosterEntryId, now);
  }
}
