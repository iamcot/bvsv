import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Nơi lưu token/ID thiết bị. Native: Keychain/Keystore. Web (chỉ để dev): localStorage. */
import type { KeyValueStore } from './kv';

export const deviceStore: KeyValueStore =
  Platform.OS === 'web'
    ? {
        get: async (k) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
        set: async (k, v) => localStorage.setItem(k, v),
        remove: async (k) => localStorage.removeItem(k),
      }
    : {
        get: (k) => SecureStore.getItemAsync(k),
        set: (k, v) => SecureStore.setItemAsync(k, v),
        remove: (k) => SecureStore.deleteItemAsync(k),
      };
