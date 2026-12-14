import * as SecureStore from "expo-secure-store";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Pressable, Text, View } from "react-native";

import { preferencesStorage } from "../src/features/auth/storage/preferences";
import { I18nProvider, useI18n } from "../src/i18n/I18nProvider";
import { ThemeProvider, useTheme } from "../src/theme/ThemeProvider";

function LocaleProbe() {
  const { locale, isRtl, setLocale, t } = useI18n();

  return (
    <View>
      <Text testID="locale-value">{locale}</Text>
      <Text testID="locale-direction">{isRtl ? "rtl" : "ltr"}</Text>
      <Text testID="localized-title">{t("more.title")}</Text>
      <Pressable testID="select-english" onPress={() => setLocale("en")}>
        <Text>English</Text>
      </Pressable>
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
      <Pressable testID="select-light" onPress={() => setMode("light")}>
        <Text>Light</Text>
      </Pressable>
    </View>
  );
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("app-local language and appearance preferences", () => {
  it("starts in Persian with RTL direction regardless of device locale", async () => {
    await render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    expect(screen.getByTestId("locale-value").props.children).toBe("fa");
    expect(screen.getByTestId("locale-direction").props.children).toBe("rtl");
    expect(screen.getByTestId("localized-title").props.children).toBe("بیشتر");
  });

  it("restores an app-local English choice and switches direction to LTR", async () => {
    await preferencesStorage.setLocale("en");

    await render(
      <I18nProvider>
        <LocaleProbe />
      </I18nProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("locale-value").props.children).toBe("en");
      expect(screen.getByTestId("locale-direction").props.children).toBe("ltr");
      expect(screen.getByTestId("localized-title").props.children).toBe("More");
    });
  });

  it("restores a saved theme and persists changes made from the provider", async () => {
    await preferencesStorage.setThemeMode("dark");

    await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("theme-mode").props.children).toBe("dark");
      expect(screen.getByTestId("resolved-theme-mode").props.children).toBe("dark");
      expect(screen.getByTestId("theme-background").props.style).toEqual({
        backgroundColor: "#0E0B1A",
      });
    });

    await fireEvent.press(screen.getByTestId("select-light"));

    await waitFor(async () => {
      expect(screen.getByTestId("theme-mode").props.children).toBe("light");
      expect(await preferencesStorage.getThemeMode()).toBe("light");
    });
  });

  it("falls back to Persian and system appearance when preference reads fail", async () => {
    jest.spyOn(SecureStore, "getItemAsync").mockRejectedValue(
      new Error("secure storage unavailable"),
    );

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
