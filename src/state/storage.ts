import Storage from 'expo-sqlite/kv-store';
import * as SecureStore from 'expo-secure-store';

/** Plain key-value store on the device (prefs, cached lists). Not for secrets. */
export const kv = {
  getItem: (k: string) => Storage.getItem(k),
  setItem: (k: string, v: string) => Storage.setItem(k, v),
  removeItem: (k: string) => Storage.removeItem(k),
};

/** Encrypted store for tokens and keys (Keychain / Android Keystore). */
export const secure = {
  get: (k: string) => SecureStore.getItemAsync(k),
  set: (k: string, v: string) => SecureStore.setItemAsync(k, v, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK }),
  del: (k: string) => SecureStore.deleteItemAsync(k),
};
