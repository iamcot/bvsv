import { UnprocessableEntityException } from '@nestjs/common';

/** Nhận diện JPEG/PNG theo chữ ký đầu file (không tin Content-Type). */
export function sniffImage(buf: Buffer): 'jpg' | 'png' | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length > 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'png';
  return null;
}

/** Đọc thân ảnh thô (image/jpeg hoặc image/png); lỗi 422 bằng tiếng Việt nếu không hợp lệ. */
export function readImageBody(body: unknown, maxBytes = 2 * 1024 * 1024) {
  const buf = Buffer.isBuffer(body) ? body : null;
  if (!buf || buf.length === 0)
    throw new UnprocessableEntityException('Thiếu thân ảnh (Content-Type image/jpeg hoặc image/png)');
  if (buf.length > maxBytes)
    throw new UnprocessableEntityException(`Ảnh quá lớn (tối đa ${Math.round(maxBytes / 1048576)} MB)`);
  const ext = sniffImage(buf);
  if (!ext) throw new UnprocessableEntityException('Chỉ nhận ảnh JPEG hoặc PNG');
  return { buf, ext, contentType: ext === 'jpg' ? 'image/jpeg' : 'image/png' };
}

export type RawRes = { setHeader(k: string, v: string): void; end(b: Buffer): void };
