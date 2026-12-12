import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "../../src/lib/api-client";
import { authApi } from "../../src/features/auth/api/auth-api";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { LoginScreen } from "../../src/features/auth/screens/LoginScreen";
import { AuthProvider } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";

jest.mock("../../src/features/auth/api/auth-api", () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  },
}));

const loginMock = authApi.login as jest.Mock;
const router = (globalThis as { __routerMock?: { replace: jest.Mock } }).__routerMock;

const safeAreaMetrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};

function Providers({ children }: PropsWithChildren) {
  return (
    <SafeAreaProvider initialMetrics={safeAreaMetrics}>
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const loginResponse = {
  accessToken: "access-token",
  refreshToken: "refresh-token",
  session: {
    id: "session-1",
    createdAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    device: { deviceId: null, label: null, platform: null, appVersion: null },
  },
  user: {
    id: "user-1",
    email: "user@example.com",
    displayName: "Test User",
    timezone: "Asia/Tehran",
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
};

beforeEach(async () => {
  loginMock.mockReset();
  await tokenStorage.clear();
});

describe("LoginScreen", () => {
  it("validates empty fields without calling the API", async () => {
    await render(<LoginScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("login-submit")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() => expect(screen.getByTestId("login-email-error")).toBeTruthy());
    expect(loginMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("login-email-error")).toHaveTextContent("ایمیل الزامی است.");
    expect(screen.getByTestId("login-password-error")).toHaveTextContent(
      "گذرواژه الزامی است.",
    );
  });

  it("signs in, persists the refresh token, and leaves the auth group", async () => {
    loginMock.mockResolvedValue(loginResponse);

    await render(<LoginScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("login-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("login-email"), " User@Example.com ");
    await fireEvent.changeText(screen.getByTestId("login-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith({
        email: "User@Example.com",
        password: "correct horse battery",
      }),
    );
    await waitFor(() => expect(router?.replace).toHaveBeenCalledWith("/(app)/home"));
    await expect(tokenStorage.getRefreshToken()).resolves.toBe("refresh-token");
  });

  it("validates the email field when it loses focus", async () => {
    await render(<LoginScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("login-email")).toBeTruthy());

    await fireEvent(screen.getByTestId("login-email"), "blur");

    await waitFor(() =>
      expect(screen.getByTestId("login-email-error")).toHaveTextContent(
        "ایمیل الزامی است.",
      ),
    );
    expect(loginMock).not.toHaveBeenCalled();
  });

  it("toggles password visibility without losing the value", async () => {
    await render(<LoginScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("login-password")).toBeTruthy());

    await fireEvent.changeText(
      screen.getByTestId("login-password"),
      "correct horse battery",
    );

    expect(screen.getByTestId("login-password").props.secureTextEntry).toBe(true);

    await fireEvent.press(screen.getByTestId("login-password-visibility"));

    expect(screen.getByTestId("login-password").props.secureTextEntry).toBe(false);
    expect(screen.getByTestId("login-password").props.value).toBe(
      "correct horse battery",
    );
  });

  it("shows the localized invalid-credentials message as an alert", async () => {
    loginMock.mockRejectedValue(
      new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password"),
    );

    await render(<LoginScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("login-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("login-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("login-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("login-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("login-form-error")).toHaveTextContent(
        "ایمیل یا گذرواژه نادرست است.",
      ),
    );
    expect(screen.getByTestId("login-form-error").props.accessibilityRole).toBe(
      "alert",
    );
    expect(router?.replace).not.toHaveBeenCalled();
  });

  it("shows a success notice after a completed registration", async () => {
    (
      globalThis as {
        __setSearchParams?: (params: Record<string, string>) => void;
      }
    ).__setSearchParams?.({ registered: "1" });

    await render(<LoginScreen />, { wrapper: Providers });

    await waitFor(() =>
      expect(screen.getByTestId("login-success")).toHaveTextContent(
        "حساب ساخته شد. برای ادامه وارد شوید.",
      ),
    );
  });
});
