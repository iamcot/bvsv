import { createApiClient, type ApiClient } from './client';
import { deviceStore } from './storage';

/**
 * Địa chỉ API, vd. http://192.168.1.10:4100/api (đặt EXPO_PUBLIC_API_URL).
 * Để trống = chế độ dùng thử: đăng nhập và dữ liệu đều là giả lập.
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

let mustListener: ((must: boolean) => void) | null = null;
/** Store đăng ký để biết khi nào server yêu cầu đổi mật khẩu. */
export const onMustChangePassword = (fn: ((must: boolean) => void) | null) => {
  mustListener = fn;
};

export const api: ApiClient | null = API_URL
  ? createApiClient({ baseUrl: API_URL, store: deviceStore, onMustChangePassword: (v) => mustListener?.(v) })
  : null;
