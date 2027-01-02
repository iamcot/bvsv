/**
 * Xác thực phía trình duyệt (P1-01). Access token (JWT 15 phút) chỉ giữ trong bộ nhớ;
 * refresh token nằm trong cookie httpOnly `bvsv_rt` do API đặt, JS không đọc được.
 * Gọi qua cùng origin `/api/*` (Next rewrite sang NestJS) để cookie là first-party.
 */

export type SessionUser = { id: string; username: string; fullName: string };
export type Me = {
  user: SessionUser;
  mustChangePassword?: boolean;
  permissions: string[];
  homeUnitId?: string | null;
  scope: { unitIds: string[]; siteIds: string[] };
};

type TokenResponse = { accessToken: string; accessExpiresAt: string; user: SessionUser };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAfterSec?: number,
  ) {
    super(message);
  }
}

let accessToken: string | null = null;
let expiresAt = 0;
let refreshing: Promise<boolean> | null = null;

function setToken(t: TokenResponse | null) {
  accessToken = t?.accessToken ?? null;
  expiresAt = t ? Date.parse(t.accessExpiresAt) : 0;
}

async function errorFrom(res: Response): Promise<ApiError> {
  let message = 'Có lỗi xảy ra, vui lòng thử lại.';
  let retry: number | undefined;
  try {
    const body = (await res.json()) as { message?: string | string[]; retryAfterSec?: number };
    if (typeof body.message === 'string') message = body.message;
    retry = body.retryAfterSec;
  } catch {
    /* thân phản hồi không phải JSON */
  }
  return new ApiError(res.status, message, retry);
}

export async function login(username: string, password: string): Promise<SessionUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password, client: 'web' }),
  });
  if (!res.ok) throw await errorFrom(res);
  const t = (await res.json()) as TokenResponse;
  setToken(t);
  return t.user;
}

/** Xin access token mới từ cookie refresh. Refresh token dùng một lần nên gộp các lời gọi đồng thời. */
export function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      if (!res.ok) {
        setToken(null);
        return false;
      }
      setToken((await res.json()) as TokenResponse);
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function logout(): Promise<void> {
  try {
    if (accessToken) {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}` },
      });
    }
  } finally {
    setToken(null);
  }
}

/** fetch kèm Bearer; tự refresh khi token sắp hết hạn hoặc bị 401 một lần. */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!accessToken || Date.now() > expiresAt - 30_000) {
    if (!(await refresh())) throw new ApiError(401, 'Phiên đăng nhập đã hết hạn.');
  }
  const send = () =>
    fetch(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${accessToken}` } });
  let res = await send();
  if (res.status === 401 && (await refresh())) res = await send();
  // Thao tác ghi thành công có thể đổi số việc chờ xử lý: báo cho menu cập nhật badge ngay.
  const method = (init.method ?? 'GET').toUpperCase();
  if (res.ok && method !== 'GET' && typeof window !== 'undefined')
    window.dispatchEvent(new Event('bvsv:mutated'));
  return res;
}

export type UploadOptions = {
  method?: string;
  headers?: Record<string, string>;
  /** Tiến độ gửi, 0..1. Chỉ đo phần gửi lên; sau 1 máy chủ còn xử lý. */
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

/**
 * Gửi file có báo tiến độ (fetch không đo được tiến độ gửi nên dùng XHR). Trả về `Response` như apiFetch,
 * nên chỗ gọi vẫn dùng `res.ok`, `res.json()`, `readError(res)`. Lỗi mạng/hủy/quá hạn ném ApiError có lý do.
 */
export async function apiUpload(path: string, body: XMLHttpRequestBodyInit, opt: UploadOptions = {}): Promise<Response> {
  if (!accessToken || Date.now() > expiresAt - 30_000) {
    if (!(await refresh())) throw new ApiError(401, 'Phiên đăng nhập đã hết hạn.');
  }
  const send = () =>
    new Promise<Response>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(opt.method ?? 'POST', path);
      xhr.responseType = 'arraybuffer';
      xhr.setRequestHeader('authorization', `Bearer ${accessToken}`);
      for (const [k, v] of Object.entries(opt.headers ?? {})) xhr.setRequestHeader(k, v);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && e.total > 0) opt.onProgress?.(e.loaded / e.total);
      };
      xhr.upload.onload = () => opt.onProgress?.(1);
      xhr.onerror = () => reject(new ApiError(0, 'Mất kết nối khi đang tải lên. Kiểm tra mạng rồi thử lại.'));
      xhr.ontimeout = () => reject(new ApiError(0, 'Máy chủ không phản hồi kịp. Thử lại sau ít phút.'));
      xhr.onabort = () => reject(new ApiError(0, 'Đã hủy tải lên.'));
      xhr.onload = () => {
        const nullBody = [101, 204, 205, 304].includes(xhr.status);
        const headers = new Headers();
        const ct = xhr.getResponseHeader('content-type');
        if (ct) headers.set('content-type', ct);
        resolve(new Response(nullBody ? null : (xhr.response as ArrayBuffer), { status: xhr.status, headers }));
      };
      opt.signal?.addEventListener('abort', () => xhr.abort(), { once: true });
      xhr.send(body);
    });
  let res = await send();
  if (res.status === 401 && (await refresh())) {
    opt.onProgress?.(0);
    res = await send();
  }
  if (res.ok && typeof window !== 'undefined') window.dispatchEvent(new Event('bvsv:mutated'));
  return res;
}

export async function fetchMe(): Promise<Me> {
  const res = await apiFetch('/api/auth/me');
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as Me;
}

/** Đổi mật khẩu của chính mình. 204 = thành công; lỗi trả câu tiếng Việt từ API. */
export async function changePassword(oldPassword: string, newPassword: string): Promise<string | null> {
  const res = await apiFetch('/api/auth/change-password', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  if (res.ok) return null;
  const e = await errorFrom(res);
  return e.status === 401 ? 'Mật khẩu hiện tại không đúng.' : e.message;
}

/** Người dùng thuộc khối quản trị (xem bảng công, tổ chức, tài khoản...) hay chỉ là cán bộ điểm danh. */
export function isAdminUser(permissions: string[]): boolean {
  return (
    permissions.includes('*') ||
    ['timesheet.read', 'users.read', 'org.write', 'roster.write', 'people.write'].some((p) =>
      permissions.includes(p),
    )
  );
}
