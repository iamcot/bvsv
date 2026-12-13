import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runImport, type ImportKind } from '@bvsv/importer';

export const runtime = 'nodejs';
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Xem trước / ghi dữ liệu nhập từ Excel. Chỉ người đăng nhập có quyền `people.write` (admin có mọi quyền):
 * route hỏi API `/auth/me` bằng chính access token của người gọi.
 * Phản hồi chỉ có số dòng, tên cột và loại lỗi, không có giá trị cá nhân.
 */
const api = () => process.env.API_INTERNAL_URL ?? 'http://localhost:4100';

async function allowed(req: Request): Promise<boolean> {
  const auth = req.headers.get('authorization');
  if (!auth) return false;
  try {
    const res = await fetch(`${api()}/api/auth/me`, { headers: { authorization: auth } });
    if (!res.ok) return false;
    const me = (await res.json()) as { permissions?: string[] };
    return Boolean(me.permissions?.includes('*') || me.permissions?.includes('people.write'));
  } catch {
    return false;
  }
}

export async function POST(req: Request): Promise<Response> {
  if (!(await allowed(req)))
    return Response.json(
      { error: 'Bạn cần đăng nhập bằng tài khoản có quyền nhập dữ liệu nhân sự.' },
      { status: 403 },
    );
  const form = await req.formData();
  const kind = form.get('kind');
  const file = form.get('file');
  const commit = form.get('commit') === '1';
  if (kind !== 'employees' && kind !== 'nvbv' && kind !== 'customers')
    return Response.json({ error: 'Loại file không hợp lệ.' }, { status: 400 });
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith('.xlsx'))
    return Response.json({ error: 'Cần file .xlsx.' }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: 'File quá lớn (tối đa 20 MB).' }, { status: 413 });

  const dir = await mkdtemp(join(tmpdir(), 'bvsv-upload-'));
  try {
    const path = join(dir, 'upload.xlsx');
    await writeFile(path, Buffer.from(await file.arrayBuffer()));
    const report = await runImport({ kind: kind as ImportKind, file: path, commit });
    // Nhập tạo chi nhánh/mục tiêu mới: báo API làm mới phạm vi đã cache, để danh sách nhân sự thấy ngay.
    if (report.committed) {
      const res = await fetch(`${api()}/api/people/import-done`, {
        method: 'POST',
        headers: { authorization: req.headers.get('authorization') ?? '' },
      }).catch(() => null);
      if (!res?.ok) console.error('scope refresh after import failed:', res?.status ?? 'network');
    }
    return Response.json(report);
  } catch (e) {
    console.error('import failed:', e instanceof Error ? e.message : 'unknown');
    return Response.json({ error: 'Không đọc được file hoặc ghi dữ liệu thất bại.' }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
