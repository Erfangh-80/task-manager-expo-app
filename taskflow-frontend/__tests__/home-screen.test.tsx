import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { authApi } from "../src/features/auth/api/auth-api";
import { HomeScreen } from "../src/features/auth/screens/HomeScreen";
import { AuthProvider } from "../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../src/features/auth/storage/token-storage";
import { I18nProvider } from "../src/i18n/I18nProvider";

const mockGetDashboardSummary = jest.fn();

jest.mock("../src/features/auth/api/auth-api", () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  },
}));

jest.mock("../src/features/dashboard/api/dashboard-api", () => ({
  createDashboardApi: () => ({ getSummary: mockGetDashboardSummary }),
}));

const refreshMock = authApi.refresh as jest.Mock;
const logoutMock = authApi.logout as jest.Mock;
const router = (globalThis as {
  __routerMock?: { push: jest.Mock };
}).__routerMock;

function Providers({ children }: PropsWithChildren) {
  return (
    <I18nProvider>
      <AuthProvider>{children}</AuthProvider>
    </I18nProvider>
  );
}

beforeEach(async () => {
  refreshMock.mockReset();
  logoutMock.mockReset();
  mockGetDashboardSummary.mockReset().mockResolvedValue({
    total: 0,
    completed: 0,
    pending: 0,
    today: 0,
    overdue: 0,
    todayTasks: [],
  });
  refreshMock.mockResolvedValue({ accessToken: "access-1", refreshToken: "refresh-1" });
  logoutMock.mockResolvedValue(undefined);
  await tokenStorage.clear();
});

describe("HomeScreen", () => {
  it("renders the authenticated shell in Persian", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    await render(<HomeScreen />, { wrapper: Providers });

    await waitFor(() => expect(screen.getByText("تسک‌فلو")).toBeTruthy());
    expect(screen.getByText("خوش آمدید")).toBeTruthy();
    expect(screen.getByText("شما وارد شده‌اید.")).toBeTruthy();
    expect(screen.queryByTestId("home-signed-in-as")).toBeNull();
  });

  it("opens the tasks screen from the home entry", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    await render(<HomeScreen />, { wrapper: Providers });
    await waitFor(() =>
      expect(screen.getByTestId("home-tasks")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("home-tasks"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks");
  });

  it("opens the categories screen from the home entry", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    await render(<HomeScreen />, { wrapper: Providers });
    await waitFor(() =>
      expect(screen.getByTestId("home-categories")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("home-categories"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/categories");
  });

  it("logs out, clears the stored token, and calls the API", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    await render(<HomeScreen />, { wrapper: Providers });
    await waitFor(() =>
      expect(screen.getByTestId("home-account-menu-trigger")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("home-account-menu-trigger"));
    await waitFor(() => expect(screen.getByTestId("home-menu-logout")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("home-menu-logout"));

    await waitFor(() => expect(logoutMock).toHaveBeenCalledWith("access-1"));
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
  });
});
