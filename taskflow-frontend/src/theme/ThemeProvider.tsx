import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { PropsWithChildren } from "react";
import { useColorScheme } from "react-native";

import { preferencesStorage } from "../features/local-data/preferences-storage";
import { useOptionalPersonalStore } from "../features/local-data/PersonalStoreProvider";
import {
  getTheme,
  lightTheme,
  type ColorTokens,
  type ResolvedThemeMode,
  type Theme,
  type ThemeMode,
} from "./tokens";

interface ThemeContextValue {
  theme: Theme;
  mode: ThemeMode;
  resolvedMode: ResolvedThemeMode;
  isDark: boolean;
  setMode(mode: ThemeMode): void;
  toggleTheme(): void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const FALLBACK: ThemeContextValue = {
  theme: lightTheme,
  mode: "light",
  resolvedMode: "light",
  isDark: false,
  setMode: () => undefined,
  toggleTheme: () => undefined,
};

interface ThemeProviderProps extends PropsWithChildren {
  initialMode?: ThemeMode;
}

export function ThemeProvider({ children, initialMode }: ThemeProviderProps) {
  const systemScheme = useColorScheme();
  const store = useOptionalPersonalStore();
  const [mode, setModeState] = useState<ThemeMode>(initialMode ?? "system");

  useEffect(() => {
    if (initialMode) return;
    let active = true;
    const load = store
      ? store.getAppPreferences().then((preferences) => preferences.themeMode)
      : preferencesStorage.getThemeMode();
    void load.then((stored) => {
      if (active && stored) setModeState(stored);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [initialMode, store]);

  const persistMode = useCallback((next: ThemeMode) => {
    if (store) {
      void store.updateAppPreferences({ themeMode: next }).catch(() => undefined);
    } else {
      void preferencesStorage.setThemeMode(next).catch(() => undefined);
    }
  }, [store]);

  const setMode = useCallback((next: ThemeMode) => {
    setModeState(next);
    persistMode(next);
  }, [persistMode]);

  const resolvedMode: ResolvedThemeMode =
    mode === "system" ? (systemScheme === "dark" ? "dark" : "light") : mode;
  const theme = getTheme(resolvedMode);

  const toggleTheme = useCallback(() => {
    setModeState((current) => {
      const resolved =
        current === "system"
          ? systemScheme === "dark"
            ? "dark"
            : "light"
          : current;
      const next: ResolvedThemeMode = resolved === "dark" ? "light" : "dark";

      persistMode(next);
      return next;
    });
  }, [persistMode, systemScheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      mode,
      resolvedMode,
      isDark: resolvedMode === "dark",
      setMode,
      toggleTheme,
    }),
    [mode, resolvedMode, setMode, theme, toggleTheme],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

/**
 * Returns the active theme. Screens rendered in isolation (for example in
 * unit tests) fall back to the light theme instead of crashing.
 */
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext) ?? FALLBACK;
}

export function useThemedStyles<T>(factory: (colors: ColorTokens) => T): T {
  const { theme } = useTheme();

  return useMemo(() => factory(theme.colors), [factory, theme.colors]);
}

export type { ColorTokens, ResolvedThemeMode, Theme, ThemeMode };
