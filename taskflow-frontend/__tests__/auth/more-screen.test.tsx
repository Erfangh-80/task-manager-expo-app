import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text } from "react-native";

import { authApi } from "../../src/features/auth/api/auth-api";
import { MoreScreen } from "../../src/features/auth/screens/MoreScreen";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function TestLoginControl() {
  const { login } = useAuth();

  return (
    <Pressable
      testID="test-login"
      onPress={() =>
        void login({ email: "noor@example.com", password: "correct horse battery" })
      }
    >
      <Text>Sign in for test</Text>
    </Pressable>
  );
}

beforeEach(async () => {
  await tokenStorage.clear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("MoreScreen preferences", () => {
  it("routes to reminder settings and the notification inbox", async () => {
    const router = (globalThis as { __routerMock?: { push: jest.Mock } }).__routerMock;
    await render(<MoreScreen />, { wrapper: Providers });

    await fireEvent.press(screen.getByTestId("more-notification-inbox"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/more/notifications-inbox");

    await fireEvent.press(screen.getByTestId("more-notification-settings"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/more/notifications");
  });

  it("exposes accessible language choices and updates the current locale", async () => {
    await render(<MoreScreen />, { wrapper: Providers });

    expect(screen.getByTestId("language-option-fa").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId("language-option-en").props.accessibilityRole).toBe(
      "radio",
    );

    await fireEvent.press(screen.getByTestId("language-option-en"));

    await waitFor(() => expect(screen.getByText("More")).toBeTruthy());
    expect(screen.getByTestId("language-option-en").props.accessibilityState).toEqual({
      selected: true,
    });
    await waitFor(async () =>
      expect(await preferencesStorage.getLocale()).toBe("en"),
    );
  });

  it("shows the authenticated display name on the account surface", async () => {
    const login = jest.spyOn(authApi, "login").mockResolvedValue({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      session: {
        id: "session-1",
        createdAt: "2026-12-01T10:00:00.000Z",
        lastSeenAt: "2026-12-01T10:00:00.000Z",
        expiresAt: "2027-01-01T10:00:00.000Z",
        device: {
          deviceId: null,
          label: null,
          platform: null,
          appVersion: null,
        },
      },
      user: {
        id: "user-1",
        email: "noor@example.com",
        displayName: "Noor Example",
        timezone: "Europe/Amsterdam",
        isActive: true,
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
      },
    });

    await render(
      <>
        <MoreScreen />
        <TestLoginControl />
      </>,
      { wrapper: Providers },
    );
    await fireEvent.press(screen.getByTestId("test-login"));

    await waitFor(() =>
      expect(screen.getByTestId("more-account-display-name").props.children).toBe(
        "Noor Example",
      ),
    );
    expect(screen.getByText("noor@example.com")).toBeTruthy();
    expect(login).toHaveBeenCalledTimes(1);
  });

  it("switches among system, light, and dark themes and recolors the current screen", async () => {
    await render(<MoreScreen />, { wrapper: Providers });

    expect(screen.getByTestId("theme-option-light").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(
      StyleSheet.flatten(screen.getByTestId("more-screen").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);

    await fireEvent.press(screen.getByTestId("theme-option-system"));
    await waitFor(() =>
      expect(
        screen.getByTestId("theme-option-system").props.accessibilityState,
      ).toMatchObject({ selected: true }),
    );
    await waitFor(async () =>
      expect(await preferencesStorage.getThemeMode()).toBe("system"),
    );

    await fireEvent.press(screen.getByTestId("theme-option-dark"));

    await waitFor(() => {
      expect(
        screen.getByTestId("theme-option-dark").props.accessibilityState,
      ).toMatchObject({ selected: true });
      expect(
        StyleSheet.flatten(screen.getByTestId("more-screen").props.style)
          .backgroundColor,
      ).toBe(darkColors.background);
    });
    await waitFor(async () =>
      expect(await preferencesStorage.getThemeMode()).toBe("dark"),
    );
  });
});
