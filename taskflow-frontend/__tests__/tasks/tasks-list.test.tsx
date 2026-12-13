import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { I18nProvider } from "../../src/i18n/I18nProvider";
import { TasksScreen } from "../../src/features/tasks/screens/TasksScreen";
import { ApiError } from "../../src/lib/api-error";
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
const mockCategoryApi = { list: jest.fn() };
const mockRequestWithAuth = jest.fn();

jest.mock("../../src/features/tasks/api/tasks-api", () => ({
  createTasksApi: () => mockApi,
}));

jest.mock("../../src/features/categories/api/categories-api", () => ({
  createCategoriesApi: () => mockCategoryApi,
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({
    state: { user: { timezone: "Asia/Tehran" } },
    requestWithAuth: mockRequestWithAuth,
  }),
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
  mockCategoryApi.list.mockReset().mockResolvedValue({
    items: [
      {
        id: "cat-1",
        name: "Work",
        color: null,
        taskCount: 0,
        createdAt: "2026-12-07T10:00:00.000Z",
        updatedAt: "2026-12-07T10:00:00.000Z",
      },
    ],
    nextCursor: null,
  });
});

describe("TasksScreen", () => {
  it("keeps search visible and opens filters with Apply and Reset actions", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId("tasks-list")).toBeTruthy());
    expect(screen.getByTestId("tasks-search")).toBeTruthy();
    expect(screen.queryByTestId("tasks-status-TODO")).toBeNull();

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    expect(screen.getByTestId("tasks-status-TODO")).toBeTruthy();
    expect(screen.getByTestId("tasks-priority-URGENT")).toBeTruthy();
    expect(screen.getByTestId("tasks-sort")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-apply")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-reset")).toBeTruthy();
  });

  it("applies filter drafts only after Apply and shows the active count", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-status-DONE"));
    await fireEvent.press(screen.getByTestId("tasks-priority-HIGH"));

    expect(mockApi.list).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: "DONE", priority: "HIGH" }),
        expect.anything(),
      ),
    );
    expect(screen.getByTestId("tasks-filter-count-value").props.children).toBe(2);
  });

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

  it("keeps existing rows and offers a refresh retry after a refresh error", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([task("task-1", "Existing task")]))
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce(page([task("task-1", "Existing task")]));

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Existing task")).toBeTruthy());

    const list = screen.getByTestId("tasks-list");
    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });

    await waitFor(() =>
      expect(screen.getByTestId("tasks-refresh-error")).toBeTruthy(),
    );
    expect(screen.getByText("Existing task")).toBeTruthy();
    expect(screen.queryByTestId("tasks-load-more-retry")).toBeNull();

    await fireEvent.press(screen.getByTestId("tasks-refresh-error-retry"));

    await waitFor(() =>
      expect(screen.queryByTestId("tasks-refresh-error")).toBeNull(),
    );
    expect(screen.getByText("Existing task")).toBeTruthy();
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

  it("shows a retryable validation error when a non-empty query canonicalizes to empty", async () => {
    mockApi.list
      .mockResolvedValueOnce(page([task("task-1", "Existing task")]))
      .mockRejectedValueOnce(
        new ApiError(
          400,
          "VALIDATION_ERROR",
          "Search query must contain searchable characters",
        ),
      )
      .mockResolvedValueOnce(page([]));

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Existing task")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("tasks-search"), "\u064B");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });

    await waitFor(() => expect(screen.getByTestId("tasks-error")).toBeTruthy());
    expect(mockApi.list).toHaveBeenLastCalledWith(
      expect.objectContaining({ q: "\u064B", page: 1, pageSize: 20 }),
      expect.anything(),
    );

    await fireEvent.press(screen.getByTestId("tasks-error-retry"));
    await waitFor(() => expect(screen.getByTestId("tasks-no-results")).toBeTruthy());
  });

  it("applies a status filter only after the user confirms it", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-status-DONE"));

    expect(mockApi.list).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: "DONE" }),
        expect.anything(),
      ),
    );
  });

  it("keeps today and overdue mutually exclusive in the applied filters", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();
    mockApi.list.mockResolvedValue(page([]));

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-filter-today"));
    await fireEvent.press(screen.getByTestId("tasks-filter-overdue"));

    expect(mockApi.list).not.toHaveBeenCalled();
    expect(screen.getByTestId("tasks-filter-today").props.accessibilityState).toEqual({
      selected: false,
    });
    expect(screen.getByTestId("tasks-filter-overdue").props.accessibilityState).toEqual({
      selected: true,
    });

    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ overdue: true, today: undefined }),
        expect.anything(),
      ),
    );
  });

  it("filters the task list by category through a visible category option", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("tasks-filter-category-cat-1")).toBeTruthy(),
    );
    mockApi.list.mockClear();

    await fireEvent.press(screen.getByTestId("tasks-filter-category-cat-1"));
    expect(mockApi.list).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: "cat-1" }),
        expect.anything(),
      ),
    );
  });

  it("loads categories across cursor pages so later categories remain selectable", async () => {
    const laterCategory = {
      id: "cat-101",
      name: "Later category",
      color: null,
      taskCount: 0,
      createdAt: "2026-12-07T10:00:00.000Z",
      updatedAt: "2026-12-07T10:00:00.000Z",
    };
    mockCategoryApi.list
      .mockResolvedValueOnce({
        items: [
          {
            id: "cat-1",
            name: "Work",
            color: null,
            taskCount: 0,
            createdAt: "2026-12-07T10:00:00.000Z",
            updatedAt: "2026-12-07T10:00:00.000Z",
          },
        ],
        nextCursor: "cursor-100",
      })
      .mockResolvedValueOnce({ items: [laterCategory], nextCursor: null });
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await waitFor(() =>
      expect(screen.getByTestId("tasks-filter-category-cat-101")).toBeTruthy(),
    );
    expect(mockCategoryApi.list).toHaveBeenNthCalledWith(
      1,
      { limit: 100 },
      expect.anything(),
    );
    expect(mockCategoryApi.list).toHaveBeenNthCalledWith(
      2,
      { limit: 100, cursor: "cursor-100" },
      expect.anything(),
    );
  });

  it("applies an exact due date or an inclusive date range from the filter sheet", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();

    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueDate"),
      "1405/09/21",
    );
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ dueDate: "2026-12-12" }),
        expect.anything(),
      ),
    );

    mockApi.list.mockClear();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueDate"),
      "",
    );
    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueFrom"),
      "1405/09/10",
    );
    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueTo"),
      "1405/10/10",
    );
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({
          dueDate: undefined,
          dueFrom: "2026-12-01",
          dueTo: "2026-12-31",
        }),
        expect.anything(),
      ),
    );
  });

  it("rejects an exact due date combined with a date range before querying", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueDate"),
      "1405/09/21",
    );
    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueFrom"),
      "1405/09/10",
    );

    expect(screen.getByTestId("tasks-filter-date-error")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-apply").props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));
    expect(mockApi.list).not.toHaveBeenCalled();
  });

  it("shows an inline error without querying an invalid due date", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();

    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueDate"),
      "1405/13/01",
    );

    await waitFor(() =>
      expect(screen.getByTestId("tasks-filter-date-error")).toBeTruthy(),
    );
    expect(
      screen.getByText("تاریخ جلالی معتبری به قالب YYYY/MM/DD وارد کنید."),
    ).toBeTruthy();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    expect(mockApi.list).not.toHaveBeenCalled();
  });

  it("shows an inline error for a reversed date range without querying", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());
    mockApi.list.mockClear();

    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueFrom"),
      "1405/10/10",
    );
    await fireEvent.changeText(
      screen.getByTestId("tasks-filter-dueTo"),
      "1405/10/09",
    );

    await waitFor(() =>
      expect(screen.getByTestId("tasks-filter-date-error")).toBeTruthy(),
    );
    expect(
      screen.getByText("تاریخ شروع باید قبل از تاریخ پایان یا برابر با آن باشد."),
    ).toBeTruthy();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 350));
    });
    expect(mockApi.list).not.toHaveBeenCalled();
  });

  it("opens Trash from the header action", async () => {
    mockApi.list.mockResolvedValueOnce(page([]));

    await renderScreen();

    await waitFor(() => expect(screen.getByTestId("tasks-trash-link")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("tasks-trash-link"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/tasks/trash");
  });

  it("resets all applied filters from the filter sheet", async () => {
    mockApi.list.mockResolvedValue(page([]));

    await renderScreen();
    await waitFor(() => expect(mockApi.list).toHaveBeenCalled());

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-status-TODO"));
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: "TODO" }),
        expect.anything(),
      ),
    );

    mockApi.list.mockClear();
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-filter-reset"));

    await waitFor(() =>
      expect(mockApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ status: undefined, priority: undefined }),
        expect.anything(),
      ),
    );
    expect(screen.queryByTestId("tasks-filter-count")).toBeNull();
  });
});
