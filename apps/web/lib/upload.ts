import { MAX_IMAGE_UPLOAD_BYTES, MAX_PDF_UPLOAD_BYTES } from '@bvsv/shared';
import { apiUpload } from './auth';
import { readError } from './use-api';

const mb = (n: number) => (n / 1048576).toFixed(1);

/**
 * Tải file PDF/ảnh lên API. Trả về câu lỗi tiếng Việt, hoặc null nếu thành công.
 * File được đọc hết vào bộ nhớ trước khi gửi: file trên OneDrive/Google Drive chưa tải về máy, hoặc
 * đang được đồng bộ, sẽ báo lỗi rõ ràng thay vì gửi dở dang.
 */
export async function uploadDocument(
  url: string,
  f: File,
  onProgress?: (fraction: number) => void,
): Promise<string | null> {
  let data: ArrayBuffer;
  try {
    data = await f.arrayBuffer();
  } catch {
    return 'Không đọc được file. Nếu file nằm trên OneDrive/Google Drive, hãy chờ đồng bộ xong (hoặc chọn "Luôn giữ trên thiết bị này") rồi thử lại.';
  }
  const head = new Uint8Array(data, 0, Math.min(5, data.byteLength));
  const isPdf = String.fromCharCode(...head) === '%PDF-';
  const max = isPdf ? MAX_PDF_UPLOAD_BYTES : MAX_IMAGE_UPLOAD_BYTES;
  if (data.byteLength > max)
    return `${isPdf ? 'File PDF' : 'Ảnh'} ${mb(data.byteLength)} MB, vượt giới hạn ${max / 1048576} MB.`;
  // Loại theo nội dung, không theo Windows: máy khách có thể báo loại lạ cho PDF.
  const type = isPdf ? 'application/pdf' : f.type || 'application/pdf';
  try {
    const res = await apiUpload(url, data, { headers: { 'content-type': type }, onProgress });
    return res.ok ? null : await readError(res);
  } catch (e) {
    return e instanceof Error && e.name === 'ApiError'
      ? e.message
      : 'Không gửi được file, kiểm tra mạng rồi thử lại.';
  }
}

/** Kiểm tra file .xlsx trước khi gửi. Trả về câu lỗi hoặc null. */
export function checkExcel(f: File, maxMb = 20): string | null {
  if (!f.name.toLowerCase().endsWith('.xlsx'))
    return `"${f.name}" không phải file .xlsx. Mở file trong Excel, chọn Lưu thành → Excel Workbook (.xlsx).`;
  if (f.size === 0) return `File "${f.name}" trống (0 byte). Nếu file nằm trên OneDrive/Google Drive, hãy chờ đồng bộ xong.`;
  if (f.size > maxMb * 1048576) return `File ${mb(f.size)} MB, vượt giới hạn ${maxMb} MB.`;
  return null;
}
