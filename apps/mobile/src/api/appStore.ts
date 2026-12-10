import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KeyValueStore } from './kv';

/** Kho lưu dữ liệu app không bí mật nhưng cần giữ khi tắt app (hàng đợi chấm công offline). */
export const appStore: KeyValueStore = {
  get: (k) => AsyncStorage.getItem(k),
  set: (k, v) => AsyncStorage.setItem(k, v),
  remove: (k) => AsyncStorage.removeItem(k),
};
