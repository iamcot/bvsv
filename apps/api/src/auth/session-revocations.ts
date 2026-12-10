import { Inject, Injectable } from '@nestjs/common';
import { KV, type Kv } from '../common/kv.js';

/** Phiên đã thu hồi: access token cũ bị từ chối cho đến khi hết hạn tự nhiên. */
@Injectable()
export class SessionRevocations {
  constructor(@Inject(KV) private readonly kv: Kv) {}
  revoke(sid: string, ttlSec: number): Promise<void> {
    return this.kv.set(`revoked:${sid}`, '1', ttlSec);
  }
  async isRevoked(sid: string): Promise<boolean> {
    return (await this.kv.get(`revoked:${sid}`)) !== null;
  }
}
