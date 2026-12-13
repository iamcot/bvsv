import { buildNvbvTemplate } from '@bvsv/importer';

export const runtime = 'nodejs';

/** Tải file mẫu nhập danh sách nhân viên bảo vệ (nvbv). Chỉ có dữ liệu giả nên không cần đăng nhập. */
export async function GET(): Promise<Response> {
  const body = await buildNvbvTemplate();
  return new Response(new Uint8Array(body), {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="mau-nvbv.xlsx"',
    },
  });
}
