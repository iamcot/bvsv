import { MAX_IMAGE_UPLOAD_BYTES, MAX_PDF_UPLOAD_BYTES } from '@bvsv/shared';
import { apiFetch } from './auth';
import { readError } from './use-api';

const mb = (n: number) => (n / 1048576).toFixed(1);

/**
 * Tải file PDF/ảnh lên API. Trả về câu lỗi tiếng Việt, hoặc null nếu thành công.
 * File được đọc hết vào bộ nhớ trước khi gửi: file trên OneDrive/Google Drive chưa tải về máy, hoặc
 * đang được đồng bộ, sẽ báo lỗi rõ ràng thay vì gửi dở dang.
 */
export async function uploadDocument(url: string, f: File): Promise<string | null> {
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
    const res = await apiFetch(url, { method: 'POST', headers: { 'content-type': type }, body: data });
    return res.ok ? null : await readError(res);
  } catch (e) {
    return e instanceof Error && e.name === 'ApiError'
      ? e.message
      : 'Không gửi được file, kiểm tra mạng rồi thử lại.';
  }
}
