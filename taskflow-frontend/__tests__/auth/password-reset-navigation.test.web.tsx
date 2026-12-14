import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";

import { LoginScreen } from "../../src/features/auth/screens/LoginScreen";
import { AuthProvider } from "../../src/features/auth/state/AuthProvider";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

jest.mock("expo-router", () => ({
  useRouter: () =>
    (globalThis as { __routerMock?: { push: jest.Mock } }).__routerMock,
  useLocalSearchParams: () => ({}),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock };
}).__routerMock;

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await preferencesStorage.setLocale("fa");
  router?.push.mockClear();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("password recovery link on Expo Web", () => {
  it.each([
    ["Persian", "fa", "رمز عبور خود را فراموش کرده‌اید؟"],
    ["English", "en", "Forgot password?"],
  ] as const)("renders the accessible %s link and navigates to recovery", async (_localeName, locale, label) => {
    await preferencesStorage.setLocale(locale);

    await act(async () => {
      root.render(
        <ThemeProvider initialMode="light">
          <I18nProvider>
            <AuthProvider>
              <LoginScreen />
            </AuthProvider>
          </I18nProvider>
        </ThemeProvider>,
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const link = container.querySelector<HTMLElement>(
      '[data-testid="login-forgot-password"]',
    );
    expect(link).not.toBeNull();
    expect(link?.getAttribute("role")).toBe("link");
    expect(link?.getAttribute("aria-label")).toBe(label);
    expect(link?.textContent).toBe(label);

    await act(async () => {
      link?.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    });

    expect(router?.push).toHaveBeenCalledWith("/(auth)/password-reset");
  });
});
