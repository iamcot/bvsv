import type { INestApplication } from '@nestjs/common';
import { XLSX_MIME } from './xlsx.js';

/** Cấu hình dùng chung cho main.ts và test: nhận thân ảnh thô cho endpoint tải ảnh chấm công. */
export function configureApp(app: INestApplication): void {
  (
    app as unknown as { useBodyParser(type: string, opts: { type: string; limit: string }): void }
  ).useBodyParser('raw', {
    type: 'image/*',
    limit: '3mb',
  });
  // File Excel lịch ca tháng nhập từ trình duyệt.
  (
    app as unknown as { useBodyParser(type: string, opts: { type: string; limit: string }): void }
  ).useBodyParser('raw', {
    type: XLSX_MIME,
    limit: '5mb',
  });
  // Biên bản nghiệm thu đã ký (bản scan PDF).
  (
    app as unknown as { useBodyParser(type: string, opts: { type: string; limit: string }): void }
  ).useBodyParser('raw', {
    type: 'application/pdf',
    limit: '8mb',
  });
}
