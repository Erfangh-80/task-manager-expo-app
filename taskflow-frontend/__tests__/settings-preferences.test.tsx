import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Pressable, Text, View } from "react-native";

import { preferencesStorage } from "../src/features/local-data/preferences-storage";
import { PersonalStoreProvider } from "../src/features/local-data/PersonalStoreProvider";
import type { PersonalStore } from "../src/features/local-data/personal-store";
import { createSqlitePersonalStore } from "../src/features/local-data/sqlite-personal-store";
import { initializePersonalDatabase } from "../src/features/local-data/sqlite-database";
import { createInMemorySQLite } from "./data-migration/in-memory-sqlite";
import { I18nProvider, useI18n } from "../src/i18n/I18nProvider";
import { ThemeProvider, useTheme } from "../src/theme/ThemeProvider";

function LocaleProbe() {
  const { locale, isRtl, setLocale, t } = useI18n();
  return (
    <View>
      <Text testID="locale-value">{locale}</Text>
      <Text testID="locale-direction">{isRtl ? "rtl" : "ltr"}</Text>
      <Text testID="localized-title">{t("more.title")}</Text>
      <Pressable testID="select-english" onPress={() => setLocale("en")}><Text>English</Text></Pressable>
    </View>
  );
}

function ThemeProbe() {
  const { mode, resolvedMode, theme, setMode } = useTheme();
  return (
    <View>
      <Text testID="theme-mode">{mode}</Text>
      <Text testID="resolved-theme-mode">{resolvedMode}</Text>
      <View testID="theme-background" style={{ backgroundColor: theme.colors.background }} />
      <Pressable testID="select-light" onPress={() => setMode("light")}><Text>Light</Text></Pressable>
    </View>
  );
}

function PersistedProviders({ children, store }: PropsWithChildren<{ store: PersonalStore }>) {
  return (
    <PersonalStoreProvider store={store}>
      <ThemeProvider>
        <I18nProvider>{children}</I18nProvider>
      </ThemeProvider>
    </PersonalStoreProvider>
  );
}

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(async () => {
  await preferencesStorage.setLocale("fa");
  await preferencesStorage.setThemeMode("system");
});

describe("local language and appearance preferences", () => {
  it("starts in Persian with RTL direction", async () => {
    await render(<I18nProvider><LocaleProbe /></I18nProvider>);
    await waitFor(() => {
      expect(screen.getByTestId("locale-value").props.children).toBe("fa");
      expect(screen.getByTestId("locale-direction").props.children).toBe("rtl");
      expect(screen.getByTestId("localized-title").props.children).toBe("بیشتر");
    });
  });

  it("restores a local English choice and switches to LTR", async () => {
    await preferencesStorage.setLocale("en");
    await render(<I18nProvider><LocaleProbe /></I18nProvider>);

    await waitFor(() => {
      expect(screen.getByTestId("locale-value").props.children).toBe("en");
      expect(screen.getByTestId("locale-direction").props.children).toBe("ltr");
      expect(screen.getByTestId("localized-title").props.children).toBe("More");
    });
  });

  it("restores and persists the local theme preference", async () => {
    await preferencesStorage.setThemeMode("dark");
    await render(<ThemeProvider><ThemeProbe /></ThemeProvider>);

    await waitFor(() => {
      expect(screen.getByTestId("theme-mode").props.children).toBe("dark");
      expect(screen.getByTestId("resolved-theme-mode").props.children).toBe("dark");
      expect(screen.getByTestId("theme-background").props.style).toEqual({ backgroundColor: "#0E0B1A" });
    });
    await fireEvent.press(screen.getByTestId("select-light"));

    await waitFor(async () => {
      expect(screen.getByTestId("theme-mode").props.children).toBe("light");
      expect(await preferencesStorage.getThemeMode()).toBe("light");
    });
  });

  it("loads and persists locale and theme through the injected SQLite PersonalStore", async () => {
    const database = createInMemorySQLite();
    let view: Awaited<ReturnType<typeof render>> | null = null;
    try {
      await initializePersonalDatabase(database.connection);
      const store = createSqlitePersonalStore(database.connection);
      view = await render(
        <>
          <LocaleProbe />
          <ThemeProbe />
        </>,
        { wrapper: ({ children }: PropsWithChildren) => <PersistedProviders store={store}>{children}</PersistedProviders> },
      );
      await waitFor(() => {
        expect(screen.getByTestId("locale-value").props.children).toBe("fa");
        expect(screen.getByTestId("theme-mode")).toBeTruthy();
      });

      await fireEvent.press(screen.getByTestId("select-english"));
      await fireEvent.press(screen.getByTestId("select-light"));
      await waitFor(async () => {
        expect(await store.getAppPreferences()).toMatchObject({ locale: "en", themeMode: "light" });
      });
    } finally {
      if (view) {
        await act(async () => {
          view?.unmount();
        });
      }
      database.close();
    }
  });

  it("falls back to Persian and system appearance when isolated preference reads fail", async () => {
    jest.spyOn(preferencesStorage, "getLocale").mockRejectedValue(new Error("read failed"));
    jest.spyOn(preferencesStorage, "getThemeMode").mockRejectedValue(new Error("read failed"));

    await render(
      <ThemeProvider>
        <I18nProvider>
          <LocaleProbe />
          <ThemeProbe />
        </I18nProvider>
      </ThemeProvider>,
    );

    expect(screen.getByTestId("locale-value").props.children).toBe("fa");
    expect(screen.getByTestId("locale-direction").props.children).toBe("rtl");
    expect(screen.getByTestId("theme-mode").props.children).toBe("system");
  });
});
