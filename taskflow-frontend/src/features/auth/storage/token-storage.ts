import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const REFRESH_TOKEN_KEY = "taskflow.auth.refreshToken";

export interface TokenStorage {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string): Promise<void>;
  clear(): Promise<void>;
}

let webRefreshToken: string | null = null;

/**
 * Refresh token storage. Native platforms use SecureStore exclusively; web is
 * a preview and falls back to memory only, never localStorage.
 */
export function createTokenStorage(platform: string = Platform.OS): TokenStorage {
  const isWeb = platform === "web";

  return {
    async getRefreshToken() {
      if (isWeb) {
        return webRefreshToken;
      }

      try {
        return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
      } catch {
        return null;
      }
    },

    async setRefreshToken(token) {
      if (isWeb) {
        webRefreshToken = token;
        return;
      }

      const options = SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
        ? { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
        : undefined;

      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, options);
    },

    async clear() {
      if (isWeb) {
        webRefreshToken = null;
        return;
      }

      await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
    },
  };
}

export const tokenStorage = createTokenStorage();
