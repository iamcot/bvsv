import type { KeyValueStore } from './kv';

export type ApiUser = { id: string; username: string; fullName: string };
export type Me = {
  user: ApiUser;
  permissions: string[];
  scope: { unitIds: string[]; siteIds: string[] };
};

type TokenPair = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  user: ApiUser;
  mustChangePassword?: boolean;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public retryAfterSec?: number,
    /** Mã lỗi nghiệp vụ của server (body.code), vd. out_of_window, already_checked_in. */
    public code?: string,
  ) {
    super(message);
  }
}

const RT_KEY = 'bvsv.refresh';
const DEVICE_KEY = 'bvsv.device';

export function uuid4(rand: () => number = Math.random): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(rand() * 16);
    return (ch === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

export type ClientOptions = {
  baseUrl: string;
  store: KeyValueStore;
  fetchImpl?: typeof fetch;
  /** Gọi khi server yêu cầu đổi mật khẩu (sau đăng nhập/refresh, hoặc khi gặp 403 password_change_required) và khi đổi xong. */
  onMustChangePassword?: (must: boolean) => void;
};

/**
 * Client API cho app: JWT truy cập giữ trong RAM, refresh token (nhận trong body, client=mobile)
 * giữ trong kho bảo mật. Tự làm mới khi gặp 401 (một lần, dùng chung giữa các request song song).
 */
export function createApiClient(opts: ClientOptions) {
  const base = opts.baseUrl.replace(/\/$/, '');
  const f = opts.fetchImpl ?? fetch;
  let access: string | null = null;
  let refreshing: Promise<boolean> | null = null;
  let mustChange = false;
  const setMust = (v: boolean) => {
    if (mustChange === v) return;
    mustChange = v;
    opts.onMustChangePassword?.(v);
  };

  async function raw(method: string, path: string, body?: unknown, token?: string | null): Promise<Response> {
    try {
      return await f(`${base}${path}`, {
        method,
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'Không kết nối được máy chủ.');
    }
  }

  async function fail(res: Response): Promise<never> {
    let msg = `Lỗi ${res.status}`;
    let retry: number | undefined;
    let code: string | undefined;
    try {
      const j = (await res.json()) as { message?: string | string[]; retryAfterSec?: number; code?: string };
      if (j.message) msg = Array.isArray(j.message) ? j.message.join('; ') : j.message;
      retry = j.retryAfterSec;
      code = j.code;
    } catch {
      /* body không phải JSON */
    }
    if (code === 'password_change_required') setMust(true);
    throw new ApiError(res.status, msg, retry, code);
  }

  async function adopt(pair: TokenPair): Promise<ApiUser> {
    access = pair.accessToken;
    setMust(pair.mustChangePassword === true);
    await opts.store.set(RT_KEY, pair.refreshToken);
    return pair.user;
  }

  async function refresh(): Promise<boolean> {
    refreshing ??= (async () => {
      try {
        const rt = await opts.store.get(RT_KEY);
        if (!rt) return false;
        const res = await raw('POST', '/auth/refresh', { refreshToken: rt });
        if (!res.ok) {
          // Refresh token hỏng/hết hạn → bỏ hẳn. Lỗi mạng thì giữ lại để thử lần sau.
          if (res.status === 401 || res.status === 403) await clear();
          return false;
        }
        await adopt((await res.json()) as TokenPair);
        return true;
      } catch {
        return false;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function clear() {
    access = null;
    await opts.store.remove(RT_KEY);
  }

  /** Gửi thân thô (ảnh). `body` là Blob/ArrayBuffer; thử lại một lần sau khi refresh token. */
  async function rawBody<T>(path: string, body: BodyInit, contentType: string): Promise<T> {
    const send = async () => {
      try {
        return await f(`${base}${path}`, {
          method: 'POST',
          headers: { 'content-type': contentType, ...(access ? { authorization: `Bearer ${access}` } : {}) },
          body,
        });
      } catch {
        throw new ApiError(0, 'Không kết nối được máy chủ.');
      }
    };
    let res = await send();
    if (res.status === 401 && (await refresh())) res = await send();
    if (!res.ok) await fail(res);
    return (await res.json()) as T;
  }

  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res = await raw(method, path, body, access);
    if (res.status === 401 && (await refresh())) res = await raw(method, path, body, access);
    if (!res.ok) await fail(res);
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  return {
    async deviceId(): Promise<string> {
      const cur = await opts.store.get(DEVICE_KEY);
      if (cur) return cur;
      const id = uuid4();
      await opts.store.set(DEVICE_KEY, id);
      return id;
    },

    async login(username: string, password: string): Promise<ApiUser> {
      const deviceId = await this.deviceId();
      const res = await raw('POST', '/auth/login', { username, password, client: 'mobile', deviceId });
      if (!res.ok) await fail(res);
      return adopt((await res.json()) as TokenPair);
    },

    /** Khôi phục phiên từ refresh token đã lưu. Trả null nếu không có/hết hạn. */
    async restore(): Promise<ApiUser | null> {
      if (!(await refresh())) return null;
      return (await request<Me>('GET', '/auth/me')).user;
    },

    me: () => request<Me>('GET', '/auth/me'),

    mustChangePassword: () => mustChange,

    /** Tự đăng ký (công khai): không trả token, sau đó đăng nhập bằng SĐT + mật khẩu vừa đặt. */
    async register(
      cccd: string,
      phone: string,
      password: string,
    ): Promise<{ username: string; message: string }> {
      const res = await raw('POST', '/auth/register', {
        cccd: cccd.replace(/\s/g, ''),
        phone: phone.trim(),
        password,
      });
      if (!res.ok) await fail(res);
      return (await res.json()) as { username: string; message: string };
    },

    /** Đổi mật khẩu (kể cả lần đầu). Thành công thì tiếp tục dùng token hiện tại; các phiên khác bị đăng xuất. */
    async changePassword(oldPassword: string, newPassword: string): Promise<void> {
      await request<void>('POST', '/auth/change-password', { oldPassword, newPassword });
      setMust(false);
    },

    async logout(): Promise<void> {
      try {
        if (access) await request<void>('POST', '/auth/logout');
      } catch {
        /* vẫn xóa phiên cục bộ */
      }
      await clear();
    },

    get: <T>(path: string) => request<T>('GET', path),
    post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
    postRaw: rawBody,

    /**
     * Gọi endpoint thật nếu có; nếu server chưa có (404/405/501) hoặc không với tới được thì
     * dùng dữ liệu giả. Các lỗi khác (401 đã refresh vẫn hỏng, 403, 422…) vẫn ném ra.
     */
    async withFallback<T>(path: string, mock: () => T): Promise<{ data: T; mocked: boolean }> {
      try {
        return { data: await request<T>('GET', path), mocked: false };
      } catch (e) {
        if (e instanceof ApiError && [0, 404, 405, 501].includes(e.status))
          return { data: mock(), mocked: true };
        throw e;
      }
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
