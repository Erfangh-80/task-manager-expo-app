import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { I18nProvider } from "../../src/i18n/I18nProvider";
import { TrashScreen } from "../../src/features/tasks/screens/TrashScreen";
import type { Task } from "../../src/features/tasks/types";

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
  listTrash: jest.fn(),
  restore: jest.fn(),
};

jest.mock("../../src/features/tasks/api/tasks-api", () => ({
  createTasksApi: () => mockApi,
}));

jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn().mockResolvedValue({ granted: false, status: "denied" }),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
  scheduleNotificationAsync: jest.fn().mockResolvedValue("notification-id"),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: jest.fn() }),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

function trashedTask(id: string, title: string): Task {
  return {
    id,
    title,
    description: null,
    status: "TODO",
    priority: "MEDIUM",
    completedAt: null,
    dueDate: null,
    categoryIds: [],
    categories: [],
    createdAt: "2026-12-07T10:00:00.000Z",
    updatedAt: "2026-12-09T10:00:00.000Z",
    deletedAt: "2026-12-09T10:00:00.000Z",
  };
}

function renderScreen() {
  return render(<TrashScreen />, { wrapper: I18nProvider });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("TrashScreen", () => {
  it("shows the empty state", async () => {
    mockApi.listTrash.mockResolvedValueOnce({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("سطل زباله خالی است")).toBeTruthy(),
    );
  });

  it("lists trashed tasks and restores a task", async () => {
    mockApi.listTrash.mockResolvedValueOnce({
      items: [trashedTask("task-1", "Old task")],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    mockApi.restore.mockResolvedValue(trashedTask("task-1", "Old task"));

    await renderScreen();

    await waitFor(() => expect(screen.getByText("Old task")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("trash-restore-task-1"));

    await waitFor(() =>
      expect(mockApi.restore).toHaveBeenCalledWith("task-1"),
    );
    await waitFor(() => expect(screen.queryByText("Old task")).toBeNull());
  });

  it("shows an error state and retries", async () => {
    mockApi.listTrash
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        items: [trashedTask("task-1", "Old task")],
        page: 1,
        pageSize: 20,
        total: 1,
      });

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("بارگذاری سطل زباله ممکن نشد")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("trash-error-retry"));

    await waitFor(() => expect(screen.getByText("Old task")).toBeTruthy());
  });

  it("navigates back", async () => {
    mockApi.listTrash.mockResolvedValueOnce({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId("trash-back")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("trash-back"));

    expect(router?.back).toHaveBeenCalled();
  });
});
