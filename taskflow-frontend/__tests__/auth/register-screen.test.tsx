import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { ApiError } from "../../src/lib/api-client";
import { authApi } from "../../src/features/auth/api/auth-api";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { RegisterScreen } from "../../src/features/auth/screens/RegisterScreen";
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

const registerMock = authApi.register as jest.Mock;
const router = (globalThis as { __routerMock?: { replace: jest.Mock } }).__routerMock;

function Providers({ children }: PropsWithChildren) {
  return (
    <I18nProvider>
      <AuthProvider>{children}</AuthProvider>
    </I18nProvider>
  );
}

beforeEach(async () => {
  registerMock.mockReset();
  await tokenStorage.clear();
});

describe("RegisterScreen", () => {
  it("validates display name, email, and password locally", async () => {
    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("register-display-name-error")).toBeTruthy(),
    );
    expect(registerMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("register-display-name-error")).toHaveTextContent(
      "نام نمایشی الزامی است.",
    );
    expect(screen.getByTestId("register-email-error")).toHaveTextContent("ایمیل الزامی است.");
    expect(screen.getByTestId("register-password-error")).toHaveTextContent(
      "گذرواژه الزامی است.",
    );
  });

  it("registers with trimmed input and returns to login", async () => {
    registerMock.mockResolvedValue({ user: { id: "user-1" } });

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-display-name"), "  Test User ");
    await fireEvent.changeText(screen.getByTestId("register-email"), " user@example.com ");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        email: "user@example.com",
        password: "correct horse battery",
        displayName: "Test User",
        timezone: "Asia/Tehran",
      }),
    );
    await waitFor(() =>
      expect(router?.replace).toHaveBeenCalledWith({
        pathname: "/(auth)/login",
        params: { registered: "1" },
      }),
    );
  });

  it("lets the user select an IANA timezone while keeping the Tehran default", async () => {
    registerMock.mockResolvedValue({ user: { id: "user-1" } });

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    expect(screen.getByTestId("register-timezone").props.value).toBe("Asia/Tehran");
    await fireEvent.changeText(
      screen.getByTestId("register-timezone"),
      "  Europe/Berlin  ",
    );
    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        email: "user@example.com",
        password: "correct horse battery",
        displayName: "Test User",
        timezone: "Europe/Berlin",
      }),
    );
  });

  it("omits a cleared optional timezone so the backend applies its default", async () => {
    registerMock.mockResolvedValue({ user: { id: "user-1" } });

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-timezone"), "");
    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith({
        email: "user@example.com",
        password: "correct horse battery",
        displayName: "Test User",
      }),
    );
  });

  it("rejects an invalid IANA timezone before sending registration", async () => {
    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.changeText(screen.getByTestId("register-timezone"), "Mars/Olympus");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("register-timezone-error")).toHaveTextContent(
        "منطقه زمانی معتبر وارد کنید.",
      ),
    );
    expect(registerMock).not.toHaveBeenCalled();
  });

  it("maps server timezone validation to the localized timezone field", async () => {
    registerMock.mockRejectedValue(
      new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
        issues: [{ path: ["timezone"], code: "custom", message: "bad" }],
      }),
    );

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("register-timezone-error")).toHaveTextContent(
        "منطقه زمانی معتبر وارد کنید.",
      ),
    );
    expect(registerMock).toHaveBeenCalledTimes(1);
  });

  it("shows the localized duplicate-email message", async () => {
    registerMock.mockRejectedValue(new ApiError(409, "EMAIL_TAKEN", "Email is already registered"));

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("register-email-error")).toHaveTextContent(
        "این ایمیل قبلاً ثبت شده است.",
      ),
    );
    expect(screen.queryByTestId("register-form-error")).toBeNull();
  });

  it("maps server validation paths to the matching fields", async () => {
    registerMock.mockRejectedValue(
      new ApiError(400, "VALIDATION_ERROR", "Request validation failed", {
        issues: [{ path: ["email"], code: "custom", message: "bad" }],
      }),
    );

    await render(<RegisterScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("register-submit")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("register-display-name"), "Test User");
    await fireEvent.changeText(screen.getByTestId("register-email"), "user@example.com");
    await fireEvent.changeText(screen.getByTestId("register-password"), "correct horse battery");
    await fireEvent.press(screen.getByTestId("register-submit"));

    await waitFor(() =>
      expect(screen.getByTestId("register-email-error")).toHaveTextContent(
        "ایمیل معتبر وارد کنید.",
      ),
    );
    expect(screen.queryByTestId("register-form-error")).toBeNull();
  });
});
