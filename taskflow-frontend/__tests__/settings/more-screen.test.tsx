import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { StyleSheet } from "react-native";

import { PersonalStoreProvider } from "../../src/features/local-data/PersonalStoreProvider";
import type { AppPreferences, PersonalStore } from "../../src/features/local-data/personal-store";
import { MoreScreen } from "../../src/features/settings/screens/MoreScreen";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

let preferences: AppPreferences;
let store: PersonalStore;

function Providers({ children }: PropsWithChildren) {
  return (
    <PersonalStoreProvider store={store}>
      <ThemeProvider>
        <I18nProvider>{children}</I18nProvider>
      </ThemeProvider>
    </PersonalStoreProvider>
  );
}

beforeEach(() => {
  preferences = { timezone: "Europe/Amsterdam", locale: null, themeMode: "light" };
  store = {
    getAppPreferences: jest.fn(async () => ({ ...preferences })),
    updateAppPreferences: jest.fn(async (patch: Partial<AppPreferences>) => {
      preferences = { ...preferences, ...patch };
      return { ...preferences };
    }),
  } as unknown as PersonalStore;
});

describe("local More screen preferences", () => {
  it("routes to local reminder and data-management screens", async () => {
    const router = (globalThis as { __routerMock?: { push: jest.Mock } }).__routerMock;
    await render(<MoreScreen />, { wrapper: Providers });

    await fireEvent.press(screen.getByTestId("more-notification-inbox"));
    expect(router?.push).toHaveBeenCalledWith("/more/notifications-inbox");

    await fireEvent.press(screen.getByTestId("more-notification-settings"));
    expect(router?.push).toHaveBeenCalledWith("/more/notifications");

    await fireEvent.press(screen.getByTestId("more-data-management"));
    expect(router?.push).toHaveBeenCalledWith("/more/data");
  });

  it("persists locale and theme changes through the injected PersonalStore", async () => {
    await render(<MoreScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("language-option-fa").props.accessibilityState).toEqual({ selected: true }));

    await fireEvent.press(screen.getByTestId("language-option-en"));
    await waitFor(() => expect(screen.getByText("More")).toBeTruthy());
    expect(store.updateAppPreferences).toHaveBeenCalledWith({ locale: "en" });
    expect(screen.getByTestId("language-option-en").props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(screen.getByTestId("theme-option-dark"));
    await waitFor(() => {
      expect(screen.getByTestId("theme-option-dark").props.accessibilityState).toEqual({ selected: true });
      expect(StyleSheet.flatten(screen.getByTestId("more-screen").props.style).backgroundColor).toBe(darkColors.background);
    });
    expect(store.updateAppPreferences).toHaveBeenCalledWith({ themeMode: "dark" });
    expect(StyleSheet.flatten(screen.getByTestId("more-screen").props.style).backgroundColor).not.toBe(lightColors.background);
  });
});
