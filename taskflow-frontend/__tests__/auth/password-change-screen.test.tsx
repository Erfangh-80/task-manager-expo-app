import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { authApi } from "../../src/features/auth/api/auth-api";
import { PasswordChangeScreen } from "../../src/features/auth/screens/PasswordChangeScreen";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { I18nProvider, useI18n } from "../../src/i18n/I18nProvider";
import { ThemeProvider, useTheme } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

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

const loginResponse = {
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

async function signIn(): Promise<void> {
  await fireEvent.press(screen.getByTestId("test-login"));
  await waitFor(() =>
    expect(screen.getByTestId("test-auth-status").props.children).toBe("authenticated"),
  );
}

async function fillValidForm(): Promise<void> {
  await fireEvent.changeText(
    screen.getByTestId("password-change-current"),
    "current-password-value",
  );
  await fireEvent.changeText(
    screen.getByTestId("password-change-new"),
    "replacement-password-value",
  );
  await fireEvent.changeText(
    screen.getByTestId("password-change-confirm"),
    "replacement-password-value",
  );
}

beforeEach(async () => {
  await tokenStorage.clear();
  jest.spyOn(authApi, "login").mockResolvedValue(loginResponse);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("PasswordChangeScreen", () => {
  it("validates required fields locally before making a request", async () => {
    const changePassword = jest.spyOn(authApi, "changePassword");
    await render(<PasswordChangeScreen />, { wrapper: Providers });

    const submit = screen.getByTestId("password-change-submit");
    expect(submit.props.accessibilityState).toMatchObject({ disabled: false });
    await fireEvent.press(submit);

    expect(screen.getByTestId("password-change-current-error")).toBeTruthy();
    expect(screen.getByTestId("password-change-new-error")).toBeTruthy();
    expect(screen.getByTestId("password-change-confirm-error")).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("shows same-password and confirmation errors beside their fields without submitting", async () => {
    const changePassword = jest.spyOn(authApi, "changePassword");
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await fireEvent.changeText(
      screen.getByTestId("password-change-current"),
      "same-password-value",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-change-new"),
      "same-password-value",
    );
    await fireEvent.changeText(
      screen.getByTestId("password-change-confirm"),
      "different-password-value",
    );

    await fireEvent.press(screen.getByTestId("password-change-submit"));

    expect(screen.getByTestId("password-change-new-error")).toBeTruthy();
    expect(screen.getByTestId("password-change-confirm-error")).toBeTruthy();
    expect(changePassword).not.toHaveBeenCalled();
  });

  it("submits only current/new values, clears fields on success, and keeps auth tokens", async () => {
    const changePassword = jest
      .spyOn(authApi, "changePassword")
      .mockResolvedValue(undefined);
    const refresh = jest.spyOn(authApi, "refresh");
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await signIn();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId("password-change-submit"));

    await waitFor(() => expect(screen.getByTestId("password-change-success")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("password-change-success").props.style)
        .backgroundColor,
    ).toBe(lightColors.successBackground);
    expect(changePassword).toHaveBeenCalledTimes(1);
    expect(changePassword.mock.calls[0]?.[0]).toEqual({
      currentPassword: "current-password-value",
      newPassword: "replacement-password-value",
    });
    expect(changePassword.mock.calls[0]?.[1]).toEqual(expect.any(Function));
    expect(screen.getByTestId("password-change-current").props.value).toBe("");
    expect(screen.getByTestId("password-change-new").props.value).toBe("");
    expect(screen.getByTestId("password-change-confirm").props.value).toBe("");
    expect(screen.getByTestId("test-auth-status").props.children).toBe("authenticated");
    expect(screen.getByTestId("test-access-token").props.children).toBe(
      "current-access-token",
    );
    await expect(tokenStorage.getRefreshToken()).resolves.toBe("current-refresh-token");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("uses the real authenticated API client for the empty-body 204 contract", async () => {
    const json = jest.fn();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 204,
      json,
    } as unknown as Response);
    const refresh = jest.spyOn(authApi, "refresh");
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await signIn();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId("password-change-submit"));

    await waitFor(() => expect(screen.getByTestId("password-change-success")).toBeTruthy());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:3000/api/v1/auth/password/change",
    );
    const requestInit = fetchMock.mock.calls[0]?.[1];
    const headers = requestInit?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer current-access-token");
    expect(JSON.parse(String(requestInit?.body))).toEqual({
      currentPassword: "current-password-value",
      newPassword: "replacement-password-value",
    });
    expect(json).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByTestId("test-auth-status").props.children).toBe("authenticated");
  });

  it("shows an incorrect-current-password error inline without refreshing or signing out", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          code: "INVALID_CURRENT_PASSWORD",
          message: "Current password is incorrect",
        },
      }),
    } as unknown as Response);
    const refresh = jest.spyOn(authApi, "refresh");
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await signIn();
    await fillValidForm();
    await fireEvent.press(screen.getByTestId("test-theme-dark"));

    await fireEvent.press(screen.getByTestId("password-change-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("password-change-current-error")).toBeTruthy(),
    );
    expect(
      StyleSheet.flatten(
        screen.getByTestId("password-change-current-error").props.style,
      ).color,
    ).toBe(darkColors.error);
    expect(screen.getByTestId("password-change-current").props.value).toBe(
      "current-password-value",
    );
    expect(screen.getByTestId("test-auth-status").props.children).toBe("authenticated");
    expect(await tokenStorage.getRefreshToken()).toBe("current-refresh-token");
    expect(refresh).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows retryable network feedback and retains all values for retry", async () => {
    jest
      .spyOn(authApi, "changePassword")
      .mockRejectedValue(new TypeError("network unavailable"));
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await signIn();
    await fillValidForm();

    await fireEvent.press(screen.getByTestId("password-change-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("password-change-request-error")).toBeTruthy(),
    );
    expect(screen.getByTestId("password-change-current").props.value).toBe(
      "current-password-value",
    );
    expect(screen.getByTestId("password-change-new").props.value).toBe(
      "replacement-password-value",
    );
    expect(screen.getByTestId("password-change-confirm").props.value).toBe(
      "replacement-password-value",
    );
  });

  it("shows progress and prevents a duplicate submission", async () => {
    let finishRequest: (() => void) | undefined;
    const changePassword = jest.spyOn(authApi, "changePassword").mockReturnValue(
      new Promise<void>((resolve) => {
        finishRequest = resolve;
      }),
    );
    await render(<PasswordChangeScreen />, { wrapper: Providers });
    await signIn();
    await fillValidForm();

    const submit = screen.getByTestId("password-change-submit");
    await fireEvent.press(submit);
    await waitFor(() =>
      expect(screen.getByTestId("password-change-submit").props.accessibilityState).toMatchObject({
        disabled: true,
        busy: true,
      }),
    );
    await fireEvent.press(screen.getByTestId("password-change-submit"));
    expect(changePassword).toHaveBeenCalledTimes(1);

    finishRequest?.();
    await waitFor(() => expect(screen.getByTestId("password-change-success")).toBeTruthy());
  });

  it("keeps machine-entered inputs LTR and renders RTL Persian in light and LTR English in dark", async () => {
    await render(<PasswordChangeScreen />, { wrapper: Providers });

    expect(screen.getByText("تغییر گذرواژه")).toBeTruthy();
    expect(
      StyleSheet.flatten(screen.getByTestId("password-change-screen").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);
    expect(
      StyleSheet.flatten(screen.getByTestId("password-change-current").props.style),
    ).toMatchObject({ writingDirection: "ltr", textAlign: "left" });
    expect(screen.getByTestId("password-change-current").props.accessibilityLabel).toBe(
      "گذرواژه فعلی",
    );
    expect(screen.getByTestId("password-change-current").props.secureTextEntry).toBe(true);
    expect(screen.getByTestId("password-change-current").props.autoCapitalize).toBe("none");

    await fireEvent.press(screen.getByTestId("password-change-current-visibility"));
    expect(screen.getByTestId("password-change-current").props.secureTextEntry).toBe(false);
    expect(
      screen.getByTestId("password-change-current-visibility").props.accessibilityLabel,
    ).toBe("پنهان کردن گذرواژه");

    await fireEvent.press(screen.getByTestId("test-locale-en"));
    await fireEvent.press(screen.getByTestId("test-theme-dark"));
    await waitFor(() => expect(screen.getByText("Change password")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("password-change-screen").props.style)
        .backgroundColor,
    ).toBe(darkColors.background);
    expect(
      StyleSheet.flatten(screen.getByText("Change password").props.style),
    ).toMatchObject({ writingDirection: "ltr", textAlign: "left" });
  });

  it("backs out through the account stack and keeps the new confirmation label accessible", async () => {
    const router = (globalThis as unknown as { __routerMock: { back: jest.Mock } })
      .__routerMock;
    await render(<PasswordChangeScreen />, { wrapper: Providers });

    expect(screen.getByText("تکرار گذرواژه جدید")).toBeTruthy();
    expect(
      screen.getByTestId("password-change-confirm-visibility").props.accessibilityRole,
    ).toBe("button");

    await fireEvent.press(screen.getByTestId("password-change-back"));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
