import { Injectable } from '@nestjs/common';

/** Phiên đã thu hồi: access token cũ bị từ chối cho đến khi hết hạn tự nhiên. */
@Injectable()
export class SessionRevocations {
  private readonly map = new Map<string, number>();
  revoke(sid: string, ttlSec: number, now = new Date()): void {
    this.map.set(sid, now.getTime() + ttlSec * 1000);
    for (const [k, until] of this.map) if (until <= now.getTime()) this.map.delete(k);
  }
  isRevoked(sid: string, now = new Date()): boolean {
    const until = this.map.get(sid);
    return until !== undefined && until > now.getTime();
  }
}
