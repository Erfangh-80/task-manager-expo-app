import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { PropsWithChildren } from "react";

import { preferencesStorage } from "../features/local-data/preferences-storage";
import { useOptionalPersonalStore } from "../features/local-data/PersonalStoreProvider";
import {
  translate,
  type Locale,
  type MessageKey,
} from "./translate";

interface I18nContextValue {
  locale: Locale;
  isRtl: boolean;
  setLocale(locale: Locale): void;
  t(key: MessageKey, params?: Record<string, string | number>): string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

const DEFAULT_LOCALE: Locale = "fa";

export function I18nProvider({ children }: PropsWithChildren) {
  const store = useOptionalPersonalStore();
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    let active = true;
    const load = store
      ? store.getAppPreferences().then((preferences) => preferences.locale)
      : preferencesStorage.getLocale();

    void load.then((stored) => {
      if (active && stored) setLocaleState(stored);
    }).catch(() => undefined);

    return () => {
      active = false;
    };
  }, [store]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (store) {
      void store.updateAppPreferences({ locale: next }).catch(() => undefined);
    } else {
      void preferencesStorage.setLocale(next).catch(() => undefined);
    }
  }, [store]);

  const t = useCallback(
    (key: MessageKey, params?: Record<string, string | number>) =>
      translate(locale, key, params),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, isRtl: locale === "fa", setLocale, t }),
    [locale, t, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);

  if (!context) {
    throw new Error("useI18n must be used inside I18nProvider");
  }

  return context;
}
