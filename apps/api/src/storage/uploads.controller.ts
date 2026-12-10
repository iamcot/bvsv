import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { workDateOf } from '@bvsv/shared';
import { Auth, RequirePermissions, type AuthedRequest } from '../auth/auth.decorators.js';
import { Clock } from '../common/clock.js';
import type { AuthContext } from '../scope/auth-context.service.js';
import { STORAGE, type Storage } from './storage.js';

const MAX_BYTES = 2 * 1024 * 1024;

function sniff(buf: Buffer): 'jpg' | 'png' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  return null;
}

/** Khóa ảnh gắn với người tải: attendance/<yyyy-mm>/<userId>/<random>.<ext>. */
export const photoKeyBelongsTo = (key: string, userId: string): boolean =>
  new RegExp(`^attendance/\\d{4}-\\d{2}/${userId}/[A-Za-z0-9_-]{16,}\\.(jpg|png)$`).test(key);

@Controller('uploads')
export class UploadsController {
  constructor(
    @Inject(STORAGE) private readonly storage: Storage,
    private readonly clock: Clock,
  ) {}

  /** Tải ảnh chấm công (thân thô image/jpeg hoặc image/png, tối đa 2 MB); trả khóa để gắn vào lượt chấm. */
  @Post('attendance-photo')
  @HttpCode(201)
  @RequirePermissions('attendance.write')
  async upload(@Auth() a: AuthContext, @Body() body: unknown, @Req() _req: AuthedRequest) {
    const buf = Buffer.isBuffer(body) ? body : null;
    if (!buf || buf.length === 0)
      throw new UnprocessableEntityException('Thiếu thân ảnh (Content-Type image/jpeg hoặc image/png)');
    if (buf.length > MAX_BYTES) throw new UnprocessableEntityException('Ảnh quá lớn (tối đa 2 MB)');
    const ext = sniff(buf);
    if (!ext) throw new UnprocessableEntityException('Chỉ nhận ảnh JPEG hoặc PNG');
    const month = workDateOf(this.clock.now()).slice(0, 7);
    const key = `attendance/${month}/${a.user.id}/${randomBytes(12).toString('base64url')}.${ext}`;
    await this.storage.put(key, buf, ext === 'jpg' ? 'image/jpeg' : 'image/png');
    return { photoKey: key };
  }

  /** Xem lại ảnh: chỉ người đã tải; xem ảnh của người khác (hậu kiểm) sẽ qua endpoint có phạm vi ở web. */
  @Get('attendance-photo/*key')
  @RequirePermissions('attendance.write')
  async read(
    @Auth() a: AuthContext,
    @Param('key') key: string | string[],
    @Res() res: { setHeader(k: string, v: string): void; end(b: Buffer): void },
  ) {
    const k = Array.isArray(key) ? key.join('/') : key;
    if (!photoKeyBelongsTo(k, a.user.id)) throw new NotFoundException();
    const f = await this.storage.get(k);
    if (!f) throw new NotFoundException();
    res.setHeader('Content-Type', f.contentType);
    res.end(f.data);
  }
}
