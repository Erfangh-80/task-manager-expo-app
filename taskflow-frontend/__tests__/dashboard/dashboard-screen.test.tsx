import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { DashboardScreen } from "../../src/features/dashboard/screens/DashboardScreen";
import type { DashboardSummary } from "../../src/features/dashboard/types";
import type { Task } from "../../src/features/tasks/types";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";
import { darkColors, lightColors } from "../../src/theme/tokens";

const getDashboardSummary = jest.fn();
const store = createTestPersonalStore({ getDashboardSummary });
const wrapper = withPersonalStore(store);
const darkWrapper = withPersonalStore(store, "dark");
const router = (globalThis as { __routerMock?: { push: jest.Mock } }).__routerMock;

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

function summary(todayTasks: Task[] = [], overrides: Partial<DashboardSummary> = {}): DashboardSummary {
  return { total: 8, completed: 3, pending: 5, today: todayTasks.length, overdue: 1, todayTasks, ...overrides };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => { resolve = next; });
  return { promise, resolve };
}

beforeEach(() => {
  getDashboardSummary.mockReset();
  router?.push.mockClear();
});

describe("local DashboardScreen", () => {
  it("loads summary counts and today's task from the injected PersonalStore", async () => {
    const pending = deferred<DashboardSummary>();
    getDashboardSummary.mockReturnValueOnce(pending.promise);
    await render(<DashboardScreen />, { wrapper });

    expect(screen.getByTestId("dashboard-loading")).toBeTruthy();
    await act(async () => pending.resolve(summary([task()])));

    await waitFor(() => expect(screen.getByTestId("dashboard-metric-total-value").props.children).toBe(8));
    expect(getDashboardSummary).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("dashboard-metric-completed-value").props.children).toBe(3);
    expect(screen.getByTestId("dashboard-metric-pending-value").props.children).toBe(5);
    expect(screen.getByTestId("dashboard-metric-today-value").props.children).toBe(1);
    expect(screen.getByTestId("dashboard-metric-overdue-value").props.children).toBe(1);
    expect(screen.getByText("Prepare report")).toBeTruthy();
    expect(screen.getByTestId("dashboard-greeting").props.children).toBe("نگاهی به کارهای شما");
    expect(screen.getByText("کارهای شما روی همین دستگاه نگهداری می‌شوند.")).toBeTruthy();
    expect(screen.queryByTestId("home-account-menu-trigger")).toBeNull();
  });

  it("shows first-run local empty state and navigates to create and task/category screens", async () => {
    getDashboardSummary.mockResolvedValueOnce(summary([], { total: 0, completed: 0, pending: 0, overdue: 0 }));
    await render(<DashboardScreen />, { wrapper });

    await waitFor(() => expect(screen.getByTestId("dashboard-empty-action")).toBeTruthy());
    expect(screen.getByText("هنوز کاری ندارید")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("dashboard-empty-action"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/new");

    router?.push.mockClear();
    await fireEvent.press(screen.getByTestId("home-tasks"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks");
    router?.push.mockClear();
    await fireEvent.press(screen.getByTestId("home-categories"));
    expect(router?.push).toHaveBeenCalledWith("/(app)/categories");
  });

  it("shows a local loading error and retries the injected store operation", async () => {
    getDashboardSummary
      .mockRejectedValueOnce(new Error("Local store unavailable"))
      .mockResolvedValueOnce(summary([task()]));
    await render(<DashboardScreen />, { wrapper });

    await waitFor(() => expect(screen.getByTestId("dashboard-error")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("dashboard-error-retry"));
    await waitFor(() => expect(screen.getByText("Prepare report")).toBeTruthy());
    expect(getDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it("keeps the loaded summary visible after refresh failure and supports retry", async () => {
    getDashboardSummary
      .mockResolvedValueOnce(summary([task()]))
      .mockRejectedValueOnce(new Error("Temporary SQLite error"))
      .mockResolvedValueOnce(summary([task()]));
    await render(<DashboardScreen />, { wrapper });
    await waitFor(() => expect(screen.getByText("Prepare report")).toBeTruthy());

    await act(async () => screen.getByTestId("dashboard-content").props.refreshControl.props.onRefresh());
    await waitFor(() => expect(screen.getByTestId("dashboard-refresh-error")).toBeTruthy());
    expect(screen.getByText("Prepare report")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("dashboard-refresh-retry"));
    await waitFor(() => expect(screen.queryByTestId("dashboard-refresh-error")).toBeNull());
    expect(getDashboardSummary).toHaveBeenCalledTimes(3);
  });

  it("uses local theme tokens and switches direction without account state", async () => {
    getDashboardSummary.mockResolvedValueOnce(summary([task()]));
    await render(<DashboardScreen />, { wrapper: darkWrapper });
    await waitFor(() => expect(screen.getByTestId("dashboard-metrics-grid")).toBeTruthy());

    expect(StyleSheet.flatten(screen.getByTestId("dashboard-screen").props.style).backgroundColor).toBe(darkColors.background);
    expect(StyleSheet.flatten(screen.getByTestId("dashboard-metrics-grid").props.style).flexDirection).toBe("row-reverse");
    await fireEvent.press(screen.getByTestId("language-toggle"));
    await waitFor(() => expect(screen.getByText("Your tasks, at a glance")).toBeTruthy());
    expect(StyleSheet.flatten(screen.getByTestId("dashboard-metrics-grid").props.style).flexDirection).toBe("row");
    expect(lightColors.background).not.toBe(darkColors.background);
  });
});
