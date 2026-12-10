import type { INestApplication } from '@nestjs/common';

/** Cấu hình dùng chung cho main.ts và test: nhận thân ảnh thô cho endpoint tải ảnh chấm công. */
export function configureApp(app: INestApplication): void {
  (
    app as unknown as { useBodyParser(type: string, opts: { type: string; limit: string }): void }
  ).useBodyParser('raw', {
    type: 'image/*',
    limit: '3mb',
  });
}
