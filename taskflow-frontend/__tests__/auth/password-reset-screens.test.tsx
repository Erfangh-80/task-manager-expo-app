import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { authApi } from "../../src/features/auth/api/auth-api";
import { PasswordResetConfirmScreen } from "../../src/features/auth/screens/PasswordResetConfirmScreen";
import { PasswordResetRequestScreen } from "../../src/features/auth/screens/PasswordResetRequestScreen";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { ApiError } from "../../src/lib/api-error";
import { I18nProvider, useI18n } from "../../src/i18n/I18nProvider";
import { ThemeProvider, useTheme } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors, spacing } from "../../src/theme/tokens";

const LOGIN_RESPONSE = {
  accessToken: "current-access-token",
  refreshToken: "current-refresh-token",
  session: {
    id: "current-session",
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
};

function TestControls() {
  const { login, state } = useAuth();
  const { setLocale } = useI18n();
  const { setMode } = useTheme();

  return (
    <View>
      <Pressable
        testID="test-login"
        onPress={() =>
          void login({ email: "noor@example.com", password: "correct horse battery" })
        }
      >
        <Text>Sign in for test</Text>
      </Pressable>
      <Text testID="test-auth-status">{state.status}</Text>
      <Text testID="test-access-token">{state.accessToken ?? ""}</Text>
      <Pressable testID="test-locale-en" onPress={() => setLocale("en")}>
        <Text>English</Text>
      </Pressable>
      <Pressable testID="test-theme-dark" onPress={() => setMode("dark")}>
        <Text>Dark</Text>
      </Pressable>
    </View>
  );
}

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>
          {children}
          <TestControls />
        </AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

async function waitForAuthRestore(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("test-auth-status").props.children).not.toBe("restoring");
  });
}

beforeEach(async () => {
  await tokenStorage.clear();
  (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
    .__setSearchParams?.({});
  jest.spyOn(authApi, "login").mockResolvedValue(LOGIN_RESPONSE);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("password reset request screen", () => {
  it("validates email locally and presents the same generic confirmation while clearing the field", async () => {
    const requestPasswordReset = jest
      .spyOn(authApi, "requestPasswordReset")
      .mockResolvedValue({
        message: "If an account exists for that email address, a reset link will be sent.",
      });
    await render(<PasswordResetRequestScreen />, { wrapper: Providers });
    await waitForAuthRestore();

    await fireEvent.press(screen.getByTestId("password-reset-request-submit"));
    expect(screen.getByTestId("password-reset-email-error")).toBeTruthy();
    expect(requestPasswordReset).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId("password-reset-email"), "  user@example.com  ");
    await fireEvent.press(screen.getByTestId("password-reset-request-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("password-reset-request-success")).toBeTruthy(),
    );
    expect(screen.getByText(
      "اگر حسابی با این نشانی ایمیل وجود داشته باشد، پیوند بازنشانی فرستاده می‌شود.",
    )).toBeTruthy();
    expect(requestPasswordReset).toHaveBeenCalledWith({ email: "user@example.com" });
    expect(screen.getByTestId("password-reset-email").props.value).toBe("");
    expect(screen.getByTestId("password-reset-request-success").props.accessibilityRole).toBe(
      "alert",
    );
  });

  it("keeps the address and offers retry feedback after a network failure", async () => {
    const requestPasswordReset = jest
      .spyOn(authApi, "requestPasswordReset")
      .mockRejectedValueOnce(new TypeError("network unavailable"))
      .mockResolvedValueOnce({ message: "generic confirmation" });
    await render(<PasswordResetRequestScreen />, { wrapper: Providers });
    await waitForAuthRestore();
    await fireEvent.changeText(
      screen.getByTestId("password-reset-email"),
      "user@example.com",
    );

    await fireEvent.press(screen.getByTestId("password-reset-request-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("password-reset-request-error")).toBeTruthy(),
    );
    expect(screen.getByTestId("password-reset-request-error").props.accessibilityRole).toBe(
      "alert",
    );
    expect(
      screen.getByTestId("password-reset-request-error").props.accessibilityLiveRegion,
    ).toBe("polite");
    expect(screen.getByTestId("password-reset-email").props.value).toBe(
      "user@example.com",
    );

    await fireEvent.press(screen.getByTestId("password-reset-request-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("password-reset-request-success")).toBeTruthy(),
    );
    expect(requestPasswordReset).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("password-reset-email").props.value).toBe("");
  });

  it("announces a busy state and prevents duplicate requests while submitting", async () => {
    let finishRequest: (() => void) | undefined;
    const requestPasswordReset = jest
      .spyOn(authApi, "requestPasswordReset")
      .mockImplementation(
        () =>
          new Promise((resolve) => {
            finishRequest = () => resolve({ message: "generic confirmation" });
          }),
      );
    await render(<PasswordResetRequestScreen />, { wrapper: Providers });
    await waitForAuthRestore();
    await fireEvent.changeText(
      screen.getByTestId("password-reset-email"),
      "user@example.com",
    );
    const submitButton = screen.getByTestId("password-reset-request-submit");

    await fireEvent.press(submitButton);

    await waitFor(() =>
      expect(submitButton.props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      }),
    );
    expect(screen.getByText("در حال ارسال درخواست…")).toBeTruthy();
    await fireEvent.press(submitButton);
    expect(requestPasswordReset).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishRequest?.();
    });
    await waitFor(() =>
      expect(screen.getByTestId("password-reset-request-success")).toBeTruthy(),
    );
  });
});

describe("password reset confirmation screen", () => {
  it("shows a safe recovery path when a deep link has no token", async () => {
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();

    expect(screen.getByTestId("password-reset-confirm-error")).toBeTruthy();
    expect(screen.getByText(
      "پیوند بازنشانی وجود ندارد یا معتبر نیست. برای ادامه پیوند تازه‌ای درخواست کنید.",
    )).toBeTruthy();
    expect(screen.queryByTestId("password-reset-new-password")).toBeNull();

    await fireEvent.press(screen.getByTestId("password-reset-confirm-request-link"));
    const router = (globalThis as unknown as { __routerMock: { replace: jest.Mock } })
      .__routerMock;
    expect(router.replace).toHaveBeenCalledWith("/(auth)/password-reset");
  });

  it("validates matching passwords with the shared policy before submission", async () => {
    (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
      .__setSearchParams?.({ token: "email-link-token" });
    const confirmPasswordReset = jest.spyOn(authApi, "confirmPasswordReset");
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();

    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "replacement password",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "different password",
    );
    await fireEvent.press(screen.getByTestId("password-reset-confirm-submit"));

    expect(screen.getByTestId("password-reset-confirm-password-error")).toBeTruthy();
    expect(confirmPasswordReset).not.toHaveBeenCalled();
    expect(screen.getByTestId("password-reset-new-password").props.secureTextEntry).toBe(true);
    expect(screen.getByTestId("password-reset-new-password").props.autoComplete).toBe(
      "new-password",
    );
  });

  it("uses one invalid-token message and keeps values so a user can request another link", async () => {
    (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
      .__setSearchParams?.({ token: "expired-token" });
    jest
      .spyOn(authApi, "confirmPasswordReset")
      .mockRejectedValue(new ApiError(400, "INVALID_PASSWORD_RESET_TOKEN", "invalid"));
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();
    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "replacement password",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "replacement password",
    );

    await fireEvent.press(screen.getByTestId("password-reset-confirm-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("password-reset-confirm-error")).toBeTruthy(),
    );
    expect(screen.getByTestId("password-reset-new-password").props.value).toBe(
      "replacement password",
    );
    expect(screen.getByTestId("password-reset-confirm-password").props.value).toBe(
      "replacement password",
    );
    expect(screen.getByTestId("password-reset-confirm-request-link")).toBeTruthy();
  });

  it("clears password fields and local auth before navigating to sign-in on success", async () => {
    (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
      .__setSearchParams?.({ token: "valid-one-time-token" });
    const confirmPasswordReset = jest
      .spyOn(authApi, "confirmPasswordReset")
      .mockResolvedValue(undefined);
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();
    await fireEvent.press(screen.getByTestId("test-login"));
    await waitFor(() =>
      expect(screen.getByTestId("test-auth-status").props.children).toBe("authenticated"),
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "  replacement password  ",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "  replacement password  ",
    );

    await fireEvent.press(screen.getByTestId("password-reset-confirm-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("test-auth-status").props.children).toBe("unauthenticated"),
    );
    expect(confirmPasswordReset).toHaveBeenCalledWith({
      token: "valid-one-time-token",
      newPassword: "  replacement password  ",
    });
    expect(screen.getByTestId("password-reset-new-password").props.value).toBe("");
    expect(screen.getByTestId("password-reset-confirm-password").props.value).toBe("");
    expect(screen.getByTestId("test-access-token").props.children).toBe("");
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
    const router = (globalThis as unknown as { __routerMock: { replace: jest.Mock } })
      .__routerMock;
    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/(auth)/login",
      params: { passwordReset: "1" },
    });
  });

  it("announces a busy state and prevents duplicate confirmations while resetting", async () => {
    (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
      .__setSearchParams?.({ token: "pending-reset-token" });
    let finishConfirmation: (() => void) | undefined;
    const confirmPasswordReset = jest
      .spyOn(authApi, "confirmPasswordReset")
      .mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishConfirmation = resolve;
          }),
      );
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();
    await fireEvent.changeText(
      screen.getByTestId("password-reset-new-password"),
      "replacement password",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-reset-confirm-password"),
      "replacement password",
    );
    const submitButton = screen.getByTestId("password-reset-confirm-submit");

    await fireEvent.press(submitButton);

    await waitFor(() =>
      expect(submitButton.props.accessibilityState).toEqual({
        disabled: true,
        busy: true,
      }),
    );
    expect(screen.getByText("در حال بازنشانی گذرواژه…")).toBeTruthy();
    await fireEvent.press(submitButton);
    expect(confirmPasswordReset).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishConfirmation?.();
    });
    await waitFor(() =>
      expect(confirmPasswordReset).toHaveBeenCalledTimes(1),
    );
    const router = (globalThis as unknown as { __routerMock: { replace: jest.Mock } })
      .__routerMock;
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith({
        pathname: "/(auth)/login",
        params: { passwordReset: "1" },
      }),
    );
  });

  it("preserves RTL/LTR text direction, theme tokens, and accessible inputs", async () => {
    (globalThis as { __setSearchParams?: (params: Record<string, string | string[]>) => void })
      .__setSearchParams?.({ token: "link-token" });
    await render(<PasswordResetConfirmScreen />, { wrapper: Providers });
    await waitForAuthRestore();

    expect(screen.getByText("گذرواژه تازه انتخاب کنید")).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByTestId("password-reset-confirm-screen-root").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);
    expect(screen.getByTestId("password-reset-new-password").props.accessibilityLabel).toBe(
      "گذرواژه جدید",
    );
    expect(
      StyleSheet.flatten(screen.getByTestId("password-reset-new-password").props.style),
    ).toMatchObject({ writingDirection: "ltr", textAlign: "left" });
    const safeAreaContent = StyleSheet.flatten(
      screen.getByTestId("password-reset-confirm-screen").props.contentContainerStyle,
    );
    expect(safeAreaContent.paddingTop).toBeGreaterThanOrEqual(spacing.xxl);
    expect(safeAreaContent.paddingBottom).toBeGreaterThanOrEqual(spacing.xxxl);

    const passwordVisibility = screen.getByTestId(
      "password-reset-new-password-visibility",
    );
    expect(passwordVisibility.props.accessibilityRole).toBe("button");
    expect(passwordVisibility.props.accessibilityLabel).toBe("نمایش گذرواژه");
    await fireEvent.press(passwordVisibility);
    expect(screen.getByTestId("password-reset-new-password").props.secureTextEntry).toBe(
      false,
    );
    expect(
      screen.getByTestId("password-reset-new-password-visibility").props.accessibilityLabel,
    ).toBe("پنهان کردن گذرواژه");
    expect(
      screen.getByTestId("password-reset-confirm-submit").props.accessibilityRole,
    ).toBe("button");
    expect(
      StyleSheet.flatten(
        screen.getByTestId("password-reset-confirm-submit").props.style,
      ).minHeight,
    ).toBeGreaterThanOrEqual(48);

    await fireEvent.press(screen.getByTestId("test-locale-en"));
    await fireEvent.press(screen.getByTestId("test-theme-dark"));
    await waitFor(() => expect(screen.getByText("Choose a new password")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("password-reset-confirm-screen-root").props.style)
        .backgroundColor,
    ).toBe(darkColors.background);
    expect(
      StyleSheet.flatten(screen.getByText("Choose a new password").props.style),
    ).toMatchObject({ writingDirection: "ltr", textAlign: "left" });
  });
});
