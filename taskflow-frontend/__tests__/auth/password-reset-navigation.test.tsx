jest.unmock("expo-router");
jest.unmock("react-native-safe-area-context");

import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Stack, useRouter } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import type { PropsWithChildren } from "react";
import { Pressable, Text, View } from "react-native";

import AuthLayout from "../../src/app/(auth)/_layout";
import { authApi } from "../../src/features/auth/api/auth-api";
import { LoginScreen } from "../../src/features/auth/screens/LoginScreen";
import { PasswordResetConfirmScreen } from "../../src/features/auth/screens/PasswordResetConfirmScreen";
import { PasswordResetRequestScreen } from "../../src/features/auth/screens/PasswordResetRequestScreen";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

const PERSIAN_FORGOT_PASSWORD_LABEL = "رمز عبور خود را فراموش کرده‌اید؟";

function RootLayout() {
  return <Stack screenOptions={{ headerShown: false }} />;
}

function TestControls() {
  const { login, state } = useAuth();
  const router = useRouter();

  return (
    <View>
      <Pressable
        testID="navigation-test-login"
        onPress={() =>
          void login({ email: "person@example.com", password: "correct horse battery" })
        }
      >
        <Text>Sign in</Text>
      </Pressable>
      <Text testID="navigation-test-auth-state">{state.status}</Text>
      <Pressable
        testID="navigation-open-email-link"
        onPress={() =>
          router.push({
            pathname: "/(auth)/password-reset-confirm",
            params: { token: "email-link-token" },
          })
        }
      >
        <Text>Open reset link</Text>
      </Pressable>
    </View>
  );
}

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function LoginRoute() {
  return (
    <>
      <LoginScreen />
      <TestControls />
    </>
  );
}

function PasswordResetRequestRoute() {
  return (
    <>
      <PasswordResetRequestScreen />
      <TestControls />
    </>
  );
}

function PasswordResetConfirmRoute() {
  return (
    <>
      <PasswordResetConfirmScreen />
      <TestControls />
    </>
  );
}

function HomeRoute() {
  return (
    <View>
      <Text>Home after authentication</Text>
      <TestControls />
    </View>
  );
}

const routes = {
  _layout: { default: RootLayout },
  "(auth)/_layout": { default: AuthLayout },
  "(auth)/login": { default: LoginRoute },
  "(auth)/password-reset": { default: PasswordResetRequestRoute },
  "(auth)/password-reset-confirm": { default: PasswordResetConfirmRoute },
  "(app)/home": { default: HomeRoute },
};

const loginResponse = {
  accessToken: "navigation-access-token",
  refreshToken: "navigation-refresh-token",
  session: {
    id: "navigation-session",
    createdAt: "2026-12-01T10:00:00.000Z",
    lastSeenAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2027-01-01T10:00:00.000Z",
    device: { deviceId: null, label: null, platform: null, appVersion: null },
  },
  user: {
    id: "navigation-user",
    email: "person@example.com",
    displayName: "Person Example",
    timezone: "Europe/Amsterdam",
    isActive: true,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
};

beforeEach(async () => {
  await tokenStorage.clear();
  await preferencesStorage.setLocale("fa");
  jest.spyOn(authApi, "login").mockResolvedValue(loginResponse);
  jest.spyOn(authApi, "confirmPasswordReset").mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("password recovery route navigation", () => {
  it("opens the request screen from Persian sign-in and returns to sign-in", async () => {
    const router = await renderRouter(routes, {
      initialUrl: "/login",
      wrapper: Providers,
    });
    await waitFor(() => expect(router.getPathname()).toBe("/login"));

    const forgotPasswordLink = screen.getByRole("link", {
      name: PERSIAN_FORGOT_PASSWORD_LABEL,
    });
    expect(screen.getByText(PERSIAN_FORGOT_PASSWORD_LABEL)).toBeTruthy();
    expect(forgotPasswordLink.props.accessibilityLabel).toBe(
      PERSIAN_FORGOT_PASSWORD_LABEL,
    );
    expect(forgotPasswordLink).toHaveStyle({ alignSelf: "flex-end" });

    await fireEvent.press(forgotPasswordLink);
    await waitFor(() => expect(router.getPathname()).toBe("/password-reset"));
    expect(screen.getByText("بازنشانی گذرواژه")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("password-reset-request-to-login"));
    await waitFor(() => expect(router.getPathname()).toBe("/login"));
    expect(screen.getByTestId("login-submit")).toBeTruthy();
  });

  it("opens the request screen with the English label and locale", async () => {
    await preferencesStorage.setLocale("en");
    const router = await renderRouter(routes, {
      initialUrl: "/login",
      wrapper: Providers,
    });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "Forgot password?" })).toBeTruthy(),
    );

    const forgotPasswordLink = screen.getByRole("link", {
      name: "Forgot password?",
    });
    expect(screen.getByText("Forgot password?")).toBeTruthy();
    expect(forgotPasswordLink.props.accessibilityLabel).toBe("Forgot password?");
    expect(forgotPasswordLink).toHaveStyle({ alignSelf: "flex-start" });

    await fireEvent.press(forgotPasswordLink);
    await waitFor(() => expect(router.getPathname()).toBe("/password-reset"));
    expect(screen.getByText("Reset your password")).toBeTruthy();
  });

  it("handles an email link while signed in and clears local auth before returning to sign-in", async () => {
    const router = await renderRouter(routes, {
      initialUrl: "/login",
      wrapper: Providers,
    });
    await waitFor(() => expect(router.getPathname()).toBe("/login"));
    await fireEvent.press(screen.getByTestId("navigation-test-login"));
    await waitFor(() =>
      expect(screen.getByTestId("navigation-test-auth-state").props.children).toBe(
        "authenticated",
      ),
    );
    await waitFor(() => expect(router.getPathname()).toBe("/home"));

    await fireEvent.press(screen.getByTestId("navigation-open-email-link"));
    await waitFor(() =>
      expect(router.getPathname()).toBe("/password-reset-confirm"),
    );
    expect(screen.getByText("گذرواژه تازه انتخاب کنید")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "replacement password",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "replacement password",
    );
    await fireEvent.press(screen.getByTestId("password-reset-confirm-submit"));

    await waitFor(() => expect(router.getPathname()).toBe("/login"));
    await waitFor(() =>
      expect(screen.getByTestId("navigation-test-auth-state").props.children).toBe(
        "unauthenticated",
      ),
    );
    expect(screen.getByTestId("login-password-reset-success")).toBeTruthy();
    expect(authApi.confirmPasswordReset).toHaveBeenCalledWith({
      token: "email-link-token",
      newPassword: "replacement password",
    });
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
  });

  it("resolves a direct Expo Router URL query token without rendering the secret", async () => {
    const router = await renderRouter(routes, {
      initialUrl: "/password-reset-confirm?token=direct-link-secret",
      wrapper: Providers,
    });

    await waitFor(() =>
      expect(router.getPathname()).toBe("/password-reset-confirm"),
    );
    expect(screen.getByTestId("password-reset-new-password")).toBeTruthy();
    expect(screen.queryByText("direct-link-secret")).toBeNull();

    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "replacement password",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "replacement password",
    );
    await fireEvent.press(screen.getByTestId("password-reset-confirm-submit"));

    await waitFor(() => expect(router.getPathname()).toBe("/login"));
    expect(authApi.confirmPasswordReset).toHaveBeenCalledWith({
      token: "direct-link-secret",
      newPassword: "replacement password",
    });
  });
});
