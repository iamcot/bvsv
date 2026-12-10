import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runImport, type ImportKind } from '@bvsv/importer';

export const runtime = 'nodejs';
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Xem trước / ghi dữ liệu nhập từ Excel. Chưa có đăng nhập thật (P1-01) nên route chỉ bật khi IMPORT_ENABLED=1
 * (máy demo/nội bộ); khi có API xác thực sẽ chuyển sang kiểm quyền `people.write`.
 * Phản hồi chỉ có số dòng, tên cột và loại lỗi, không có giá trị cá nhân.
 */
export async function POST(req: Request): Promise<Response> {
  if (process.env.IMPORT_ENABLED !== '1')
    return Response.json(
      { error: 'Chức năng nhập Excel chưa được bật (IMPORT_ENABLED=1).' },
      { status: 403 },
    );
  const form = await req.formData();
  const kind = form.get('kind');
  const file = form.get('file');
  const commit = form.get('commit') === '1';
  if (kind !== 'employees' && kind !== 'customers')
    return Response.json({ error: 'Loại file không hợp lệ.' }, { status: 400 });
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx'))
    return Response.json({ error: 'Cần file .xlsx.' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'File quá lớn (tối đa 20 MB).' }, { status: 413 });

  const dir = await mkdtemp(join(tmpdir(), 'bvsv-upload-'));
  try {
    const path = join(dir, 'upload.xlsx');
    await writeFile(path, Buffer.from(await file.arrayBuffer()));
    const report = await runImport({ kind: kind as ImportKind, file: path, commit });
    return Response.json(report);
  } catch (e) {
    console.error('import failed:', e instanceof Error ? e.message : 'unknown');
    return Response.json({ error: 'Không đọc được file hoặc ghi dữ liệu thất bại.' }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
