import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import type { PropsWithChildren } from "react";

import { DashboardScreen } from "../../src/features/dashboard/screens/DashboardScreen";
import type { DashboardSummary } from "../../src/features/dashboard/types";
import type { Task } from "../../src/features/tasks/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { preferencesStorage } from "../../src/features/auth/storage/preferences";
import { darkColors, lightColors } from "../../src/theme/tokens";
import { ThemeProvider } from "../../src/theme/ThemeProvider";

const mockRequestWithAuth = jest.fn();
const mockLogout = jest.fn();
const mockAuth = {
  user: {
    id: "user-1",
    displayName: "Sara",
    email: "sara@example.com",
    timezone: "Asia/Tehran",
  },
};

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({
    state: mockAuth,
    requestWithAuth: mockRequestWithAuth,
    logout: mockLogout,
  }),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock };
}).__routerMock;

function Providers({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="light">
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

function DarkProviders({ children }: PropsWithChildren) {
  return (
    <ThemeProvider initialMode="dark">
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Prepare report",
    description: null,
    status: "TODO",
    priority: "URGENT",
    completedAt: null,
    dueDate: "2026-12-12",
    categoryIds: [],
    categories: [],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function summary(
  todayTasks: Task[] = [],
  overrides: Partial<DashboardSummary> = {},
): DashboardSummary {
  return {
    total: 8,
    completed: 3,
    pending: 5,
    today: todayTasks.length,
    overdue: 1,
    todayTasks,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

beforeEach(async () => {
  await preferencesStorage.setLocale("fa");
  mockAuth.user.displayName = "Sara";
  mockRequestWithAuth.mockReset();
  mockLogout.mockReset();
  router?.push.mockClear();
});

describe("DashboardScreen", () => {
  it("loads real summary counts and today's tasks after showing loading", async () => {
    const pending = deferred<DashboardSummary>();
    mockRequestWithAuth.mockReturnValueOnce(pending.promise);

    await render(<DashboardScreen />, { wrapper: Providers });

    expect(screen.getByTestId("dashboard-loading")).toBeTruthy();

    await act(async () => {
      pending.resolve(summary([task()]));
    });

    await waitFor(() => {
      expect(screen.getByTestId("dashboard-metric-total")).toBeTruthy();
      expect(screen.getByTestId("dashboard-metric-total-value").props.children).toBe(8);
    });
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-screen").props.style)
        .backgroundColor,
    ).toBe(lightColors.background);
    expect(screen.getByTestId("dashboard-metric-total").props.accessible).toBe(true);
    expect(screen.getByTestId("dashboard-metric-total").props.accessibilityLabel).toBe(
      "همه کارها: 8",
    );
    expect(screen.getByTestId("dashboard-metric-completed-value").props.children).toBe(3);
    expect(screen.getByTestId("dashboard-metric-pending-value").props.children).toBe(5);
    expect(screen.getByTestId("dashboard-metric-today-value").props.children).toBe(1);
    expect(screen.getByTestId("dashboard-metric-overdue-value").props.children).toBe(1);
    expect(screen.getByText("Prepare report")).toBeTruthy();
    expect(mockRequestWithAuth).toHaveBeenCalledWith(
      "/api/v1/dashboard/summary",
      { signal: expect.any(AbortSignal) },
    );
  });

  it("reveals logout from the account icon menu instead of showing it on Home", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(summary());
    mockLogout.mockResolvedValueOnce(undefined);

    await render(<DashboardScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("dashboard-metrics-grid")).toBeTruthy());

    expect(screen.queryByTestId("home-logout")).toBeNull();
    expect(screen.queryByTestId("home-menu-logout")).toBeNull();

    const accountTrigger = screen.getByTestId("home-account-menu-trigger");
    expect(accountTrigger.props.accessibilityState).toMatchObject({ expanded: false });

    await fireEvent.press(accountTrigger);

    expect(screen.getByTestId("home-account-menu")).toBeTruthy();
    expect(screen.getByTestId("home-menu-logout").props.accessibilityRole).toBe(
      "menuitem",
    );
    expect(accountTrigger.props.accessibilityState).toMatchObject({ expanded: true });

    await fireEvent.press(screen.getByTestId("home-account-menu-dismiss"));
    expect(screen.queryByTestId("home-account-menu")).toBeNull();
    expect(
      screen.getByTestId("home-account-menu-trigger").props.accessibilityState,
    ).toMatchObject({ expanded: false });

    await fireEvent.press(screen.getByTestId("home-account-menu-trigger"));
    await fireEvent.press(screen.getByTestId("home-menu-logout"));

    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("home-account-menu")).toBeNull();
  });

  it("aligns the greeting to the reading direction for each locale", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(summary());

    await render(<DashboardScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("dashboard-greeting")).toBeTruthy());

    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-greeting").props.style),
    ).toMatchObject({ textAlign: "right", writingDirection: "rtl" });
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-hero").props.style).alignItems,
    ).toBe("flex-end");
    expect(
      StyleSheet.flatten(screen.getByTestId("home-header-actions").props.style)
        .flexDirection,
    ).toBe("row-reverse");

    await fireEvent.press(screen.getByTestId("language-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-greeting").props.children).toBe(
        "Welcome back, Sara",
      ),
    );
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-greeting").props.style),
    ).toMatchObject({ textAlign: "left", writingDirection: "ltr" });
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-hero").props.style).alignItems,
    ).toBe("flex-start");
    expect(
      StyleSheet.flatten(screen.getByTestId("home-header-actions").props.style)
        .flexDirection,
    ).toBe("row");
  });

  it("handles an empty display name without substituting email or fake initials", async () => {
    mockAuth.user.displayName = "   ";
    mockRequestWithAuth.mockResolvedValueOnce(summary());

    await render(<DashboardScreen />, { wrapper: Providers });
    await waitFor(() =>
      expect(screen.getByTestId("dashboard-greeting").props.children).toBe(
        "خوش آمدید",
      ),
    );

    await fireEvent.press(screen.getByTestId("home-account-menu-trigger"));
    expect(screen.queryByTestId("home-menu-signed-in-as")).toBeNull();
    expect(screen.queryByTestId("home-account-avatar")).toBeNull();
    expect(screen.getByText("sara@example.com")).toBeTruthy();
  });

  it("shows a first-task empty state and navigates to task creation", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(
      summary([], { total: 0, completed: 0, pending: 0, overdue: 0 }),
    );

    await render(<DashboardScreen />, { wrapper: Providers });

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-empty-action")).toBeTruthy(),
    );
    expect(screen.getByText("هنوز کاری ندارید")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("dashboard-empty-action"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/new");
  });

  it("explains when there are tasks but none due today", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(
      summary([], { total: 4, completed: 2, pending: 2, overdue: 0 }),
    );

    await render(<DashboardScreen />, { wrapper: Providers });

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-today-empty")).toBeTruthy(),
    );
    expect(screen.getByText("امروز کاری برای انجام ندارید")).toBeTruthy();
    expect(screen.queryByTestId("dashboard-empty-action")).toBeNull();
  });

  it("shows an initial error and retries the authenticated request", async () => {
    mockRequestWithAuth
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(summary([task()]));

    await render(<DashboardScreen />, { wrapper: Providers });

    await waitFor(() => expect(screen.getByTestId("dashboard-error")).toBeTruthy());
    expect(screen.getByText("بارگذاری داشبورد ممکن نشد")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("dashboard-error-retry"));

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-metric-total-value").props.children).toBe(8),
    );
    expect(mockRequestWithAuth).toHaveBeenCalledTimes(2);
  });

  it("keeps the loaded summary visible after refresh failure and offers retry", async () => {
    mockRequestWithAuth
      .mockResolvedValueOnce(summary([task()]))
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(summary([task()]));

    await render(<DashboardScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByText("Prepare report")).toBeTruthy());

    await act(async () => {
      screen
        .getByTestId("dashboard-content")
        .props.refreshControl.props.onRefresh();
    });

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-refresh-error")).toBeTruthy(),
    );
    expect(screen.getByText("Prepare report")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("dashboard-refresh-retry"));

    await waitFor(() =>
      expect(screen.queryByTestId("dashboard-refresh-error")).toBeNull(),
    );
    expect(screen.getByText("Prepare report")).toBeTruthy();
    expect(mockRequestWithAuth).toHaveBeenCalledTimes(3);
  });

  it("opens today's task details and retains task and category entry navigation", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(summary([task()]));

    await render(<DashboardScreen />, { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId("task-row-task-1")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("task-row-task-1"));
    expect(router?.push).toHaveBeenCalledWith({
      pathname: "/(app)/tasks/[taskId]",
      params: { taskId: "task-1" },
    });

    router?.push.mockClear();
    await fireEvent.press(screen.getByTestId("dashboard-see-all-tasks"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks");

    router?.push.mockClear();
    await fireEvent.press(screen.getByTestId("home-categories"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/categories");
  });

  it("uses semantic dark theme tokens and mirrors Persian to English direction", async () => {
    mockRequestWithAuth.mockResolvedValueOnce(summary([task()]));

    await render(<DashboardScreen />, { wrapper: DarkProviders });

    await waitFor(() =>
      expect(screen.getByTestId("dashboard-metrics-grid")).toBeTruthy(),
    );
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-screen").props.style)
        .backgroundColor,
    ).toBe(darkColors.background);
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-metric-total").props.style)
        .backgroundColor,
    ).toBe(darkColors.surface);
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-metrics-grid").props.style)
        .flexDirection,
    ).toBe("row-reverse");

    await fireEvent.press(screen.getByTestId("language-toggle"));

    await waitFor(() => expect(screen.getByText("Your task overview")).toBeTruthy());
    expect(
      StyleSheet.flatten(screen.getByTestId("dashboard-metrics-grid").props.style)
        .flexDirection,
    ).toBe("row");
  });
});
