import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { Pressable, Text } from "react-native";

import { authApi } from "../../src/features/auth/api/auth-api";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>
        <AuthProvider>{children}</AuthProvider>
      </I18nProvider>
    </ThemeProvider>
  );
}

function ClearSessionControl() {
  const { clearLocalSession, state } = useAuth();
  return (
    <>
      <Text testID="auth-status">{state.status}</Text>
      <Pressable testID="clear-session" onPress={() => void clearLocalSession()}>
        <Text>Clear session</Text>
      </Pressable>
    </>
  );
}

describe("AuthProvider local session clearing", () => {
  beforeEach(async () => {
    await tokenStorage.clear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("clears in-memory auth and SecureStore without a second server logout", async () => {
    jest.spyOn(authApi, "login").mockResolvedValue({
      accessToken: "access-token",
      refreshToken: "refresh-token",
      session: {
        id: "22222222-2222-4222-8222-222222222222",
        createdAt: "2026-12-12T10:00:00.000Z",
        lastSeenAt: "2026-12-12T10:00:00.000Z",
        expiresAt: "2027-01-11T10:00:00.000Z",
        device: { deviceId: null, label: null, platform: null, appVersion: null },
      },
      user: {
        id: "11111111-1111-4111-8111-111111111111",
        email: "user@example.com",
        displayName: "User",
        timezone: "Europe/Amsterdam",
        isActive: true,
        createdAt: "2026-12-12T10:00:00.000Z",
        updatedAt: "2026-12-12T10:00:00.000Z",
      },
    });
    const logout = jest.spyOn(authApi, "logout").mockResolvedValue(undefined);

    await render(<><ClearSessionControl /><LoginControl /></>, { wrapper: Providers });
    await fireEvent.press(screen.getByTestId("login-control"));
    await waitFor(() => expect(screen.getByTestId("auth-status").props.children).toBe("authenticated"));
    expect(await tokenStorage.getRefreshToken()).toBe("refresh-token");

    await fireEvent.press(screen.getByTestId("clear-session"));

    await waitFor(() => expect(screen.getByTestId("auth-status").props.children).toBe("unauthenticated"));
    expect(await tokenStorage.getRefreshToken()).toBeNull();
    expect(logout).not.toHaveBeenCalled();
  });
});

function LoginControl() {
  const { login } = useAuth();
  return (
    <Pressable
      testID="login-control"
      onPress={() => void login({ email: "user@example.com", password: "correct horse battery" })}
    >
      <Text>Sign in</Text>
    </Pressable>
  );
}
