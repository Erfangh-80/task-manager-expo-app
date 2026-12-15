import { Platform } from "react-native";

import type { Locale } from "../../i18n/translate";
import type { ThemeMode } from "../../theme/tokens";

export interface PreferencesStorage {
  getLocale(): Promise<Locale | null>;
  setLocale(locale: Locale): Promise<void>;
  getThemeMode(): Promise<ThemeMode | null>;
  setThemeMode(mode: ThemeMode): Promise<void>;
}

let fallbackLocale: Locale | null = null;
let fallbackThemeMode: ThemeMode | null = null;

/** Non-persistent fallback for provider tests rendered without a PersonalStore. */
export function createPreferencesStorage(_platform: string = Platform.OS): PreferencesStorage {
  return {
    async getLocale() { return fallbackLocale; },
    async setLocale(locale) { fallbackLocale = locale; },
    async getThemeMode() { return fallbackThemeMode; },
    async setThemeMode(mode) { fallbackThemeMode = mode; },
  };
}

export const preferencesStorage = createPreferencesStorage();
