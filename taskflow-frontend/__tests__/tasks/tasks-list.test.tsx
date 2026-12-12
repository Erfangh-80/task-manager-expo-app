import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { I18nProvider } from "../../src/i18n/I18nProvider";
import { TasksScreen } from "../../src/features/tasks/screens/TasksScreen";
import type {
  Task,
  TaskListResponse,
} from "../../src/features/tasks/types";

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

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: jest.fn() }),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

function task(id: string, title: string, overrides: Partial<Task> = {}): Task {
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
    updatedAt: "2026-12-07T10:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

function page(items: Task[], total = items.length): TaskListResponse {
  return { items, page: 1, pageSize: 20, total };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function renderScreen() {
  return render(<TasksScreen />, { wrapper: I18nProvider });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("TasksScreen", () => {
  it("shows loading and then the populated list", async () => {
    const pending = deferred<TaskListResponse>();
    mockApi.list.mockReturnValueOnce(pending.promise);

    await renderScreen();

    expect(screen.getByTestId("tasks-loading")).toBeTruthy();

    pending.resolve(page([task("task-1", "Write report")]));

    await waitFor(() => expect(screen.getByText("Write report")).toBeTruthy());
    expect(mockApi.list).toHaveBeenCalledWith(
      expect.objectContaining({ page: 1, pageSize: 20 }),
      expect.anything(),
    );
  });

  it("shows the first-run empty state and opens the create screen", async () => {
    mockApi.list.mockResolvedValueOnce(page([]));

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("هنوز کاری ندارید")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("tasks-empty-action"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/new");
  });

  it("shows an error state and retries", async () => {
    mockApi.list
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(page([task("task-1", "Write report")]));

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("بارگذاری کارها ممکن نشد")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("tasks-error-retry"));

    await waitFor(() => expect(screen.getByText("Write report")).toBeTruthy());
  });

  it("opens a task when its row is pressed", async () => {
    mockApi.list.mockResolvedValueOnce(page([task("task-1", "Write report")]));

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId("task-row-task-1")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("task-row-task-1"));

    expect(router?.push).toHaveBeenCalledWith({
      pathname: "/(app)/tasks/[taskId]",
      params: { taskId: "task-1" },
    });
  });

  it("refetches when a status filter is selected", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-status-DONE"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: "DONE" }),
        expect.anything(),
      ),
    );
  });

  it("keeps today and overdue mutually exclusive", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-filter-today"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ today: true, overdue: undefined }),
        expect.anything(),
      ),
    );

    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-filter-overdue"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ overdue: true, today: undefined }),
        expect.anything(),
      ),
    );
  });

  it("opens Trash from the header action", async () => {
    mockApi.list.mockResolvedValueOnce(page([]));

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId("tasks-trash-link")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("tasks-trash-link"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/trash");
  });

  it("clears all filters through the clear action", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());

    await fireEvent.press(screen.getByTestId("tasks-status-TODO"));

    await waitFor(() => expect(screen.getByTestId("tasks-clear-filters")).toBeTruthy());

    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-clear-filters"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: undefined, priority: undefined }),
        expect.anything(),
      ),
    );
  });
});
