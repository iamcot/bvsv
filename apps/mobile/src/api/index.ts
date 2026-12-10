import { createApiClient, type ApiClient } from './client';
import { deviceStore } from './storage';

/**
 * Địa chỉ API, vd. http://192.168.1.10:4000/api (đặt EXPO_PUBLIC_API_URL).
 * Để trống = chế độ dùng thử: đăng nhập và dữ liệu đều là giả lập.
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

export const api: ApiClient | null = API_URL
  ? createApiClient({ baseUrl: API_URL, store: deviceStore })
  : null;
