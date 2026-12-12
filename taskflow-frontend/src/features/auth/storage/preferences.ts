import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { Locale } from "../../../i18n/translate";
import type { ThemeMode } from "../../../theme/tokens";

const LOCALE_KEY = "taskflow.locale";
const THEME_KEY = "taskflow.theme";

export interface PreferencesStorage {
  getLocale(): Promise<Locale | null>;
  setLocale(locale: Locale): Promise<void>;
  getThemeMode(): Promise<ThemeMode | null>;
  setThemeMode(mode: ThemeMode): Promise<void>;
}

let webLocale: Locale | null = null;
let webThemeMode: ThemeMode | null = null;

/**
 * Non-secret UI preferences. Native platforms use SecureStore so the value is
 * device-bound; web preview keeps it in memory. Auth tokens never live here.
 */
export function createPreferencesStorage(
  platform: string = Platform.OS,
): PreferencesStorage {
  const isWeb = platform === "web";

  async function read(key: string): Promise<string | null> {
    if (isWeb) {
      return key === LOCALE_KEY ? webLocale : webThemeMode;
    }

    try {
      return await SecureStore.getItemAsync(key);
    } catch {
      return null;
    }
  }

  async function write(key: string, value: string): Promise<void> {
    if (isWeb) {
      if (key === LOCALE_KEY) {
        webLocale = value as Locale;
      } else {
        webThemeMode = value as ThemeMode;
      }
      return;
    }

    await SecureStore.setItemAsync(key, value);
  }

  return {
    async getLocale() {
      const stored = await read(LOCALE_KEY);
      return stored === "fa" || stored === "en" ? stored : null;
    },

    async setLocale(locale) {
      await write(LOCALE_KEY, locale);
    },

    async getThemeMode() {
      const stored = await read(THEME_KEY);
      return stored === "system" || stored === "light" || stored === "dark"
        ? stored
        : null;
    },

    async setThemeMode(mode) {
      await write(THEME_KEY, mode);
    },
  };
}

export const preferencesStorage = createPreferencesStorage();
