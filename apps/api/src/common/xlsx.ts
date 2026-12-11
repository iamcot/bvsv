import type { Response } from 'express';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Trả file xlsx dạng tải về (tên file không dấu để mọi trình duyệt đều nhận). */
export function sendXlsx(res: Response, filename: string, buf: Buffer): Buffer {
  res.setHeader('Content-Type', XLSX_MIME);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'no-store');
  return buf;
}

/** Chữ cột Excel từ số thứ tự (1 → A). */
export function colName(n: number): string {
  let s = '';
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}
