import { ApiError, apiFetch } from './auth';
import { readError } from './use-api';

export type Unmet = { code: 'age' | 'height' | 'experience' | 'certificate'; label: string; detail: string };
export type DispatchPostResult =
  | { kind: 'ok'; data: { id: string } }
  | { kind: 'unmet'; message: string; unmet: Unmet[] }
  | { kind: 'error'; message: string };

/** Tạo lệnh điều động; 422 `standard_unmet` trả về danh sách tiêu chuẩn chưa đạt để duyệt ngoại lệ. */
export async function postDispatch(body: Record<string, unknown>): Promise<DispatchPostResult> {
  try {
    const res = await apiFetch('/api/dispatches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) return { kind: 'ok', data: (await res.json()) as { id: string } };
    if (res.status === 422) {
      const j = (await res
        .clone()
        .json()
        .catch(() => null)) as {
        code?: string;
        message?: string;
        unmet?: Unmet[];
      } | null;
      if (j?.code === 'standard_unmet') {
        return {
          kind: 'unmet',
          message: j.message ?? 'Chưa đạt tiêu chuẩn của mục tiêu.',
          unmet: j.unmet ?? [],
        };
      }
    }
    return { kind: 'error', message: await readError(res) };
  } catch (e) {
    return { kind: 'error', message: e instanceof ApiError ? e.message : 'Không kết nối được máy chủ.' };
  }
}
