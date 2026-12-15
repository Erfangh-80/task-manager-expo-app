import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";
import { TaskFormScreen } from "../../src/features/tasks/screens/TaskFormScreen";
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

const mockCategoriesApi = {
  list: jest.fn(),
};

jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn().mockResolvedValue({
    status: "denied",
    granted: false,
    canAskAgain: true,
  }),
  getAllScheduledNotificationsAsync: jest.fn().mockResolvedValue([]),
  scheduleNotificationAsync: jest.fn().mockResolvedValue("notification-id"),
  cancelScheduledNotificationAsync: jest.fn().mockResolvedValue(undefined),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Original title",
    description: "Original description",
    status: "TODO",
    priority: "MEDIUM",
    completedAt: null,
    dueDate: "2026-12-10",
    categoryIds: ["cat-1"],
    categories: [{ id: "cat-1", name: "Work", color: null }],
    createdAt: "2026-12-07T10:00:00.000Z",
    updatedAt: "2026-12-07T10:00:00.000Z",
    deletedAt: null,
    ...overrides,
  };
}

const store = createTestPersonalStore({
  listTasks: (params) => mockApi.list(params),
  getTask: (id) => mockApi.get(id),
  createTask: (input) => mockApi.create(input),
  updateTask: (id, input) => mockApi.update(id, input),
  moveTaskToTrash: (id) => mockApi.remove(id),
  listCategories: (params) => mockCategoriesApi.list(params),
});
const wrapper = withPersonalStore(store);

function renderCreate() {
  return render(<TaskFormScreen mode="create" />, { wrapper });
}

function renderEdit() {
  return render(<TaskFormScreen mode="edit" taskId="task-1" />, { wrapper });
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  Object.values(mockCategoriesApi).forEach((fn) => fn.mockReset());
  mockCategoriesApi.list.mockResolvedValue({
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

describe("TaskFormScreen create", () => {
  it("validates the title before submitting", async () => {
    await renderCreate();

    await fireEvent.press(screen.getByTestId("task-form-submit"));

    expect(screen.getByText("عنوان کار الزامی است.")).toBeTruthy();
    expect(mockApi.create).not.toHaveBeenCalled();
  });

  it("creates a task with defaults and selected categories", async () => {
    mockApi.create.mockResolvedValue(task({ id: "new-task" }));

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("task-form-title"), "  New task  ");

    await waitFor(() =>
      expect(screen.getByTestId("task-form-categories-option-cat-1")).toBeTruthy(),
    );
    await fireEvent.press(screen.getByTestId("task-form-categories-option-cat-1"));

    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith({
        title: "New task",
        description: null,
        status: "TODO",
        priority: "MEDIUM",
        dueDate: null,
        categoryIds: ["cat-1"],
      }),
    );
    expect(router?.back).toHaveBeenCalled();
  });

  it("allows assigning a category from a later cursor page", async () => {
    const laterCategory = {
      id: "cat-101",
      name: "Later category",
      color: null,
      taskCount: 0,
      createdAt: "2026-12-07T10:00:00.000Z",
      updatedAt: "2026-12-07T10:00:00.000Z",
    };
    mockCategoriesApi.list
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
    mockApi.create.mockResolvedValue(task({ id: "new-task" }));

    await renderCreate();
    await fireEvent.changeText(screen.getByTestId("task-form-title"), "New task");

    await waitFor(() =>
      expect(
        screen.getByTestId("task-form-categories-option-cat-101"),
      ).toBeTruthy(),
    );
    await fireEvent.press(
      screen.getByTestId("task-form-categories-option-cat-101"),
    );
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ categoryIds: ["cat-101"] }),
      ),
    );
    expect(mockCategoriesApi.list).toHaveBeenNthCalledWith(
      2,
      { limit: 100, cursor: "cursor-100" },
    );
  });

  it("selects a date in the localized calendar and sends Gregorian YYYY-MM-DD to the API", async () => {
    mockApi.create.mockResolvedValue(task({ id: "new-task" }));
    const now = new Date();
    const dueDate = [
      String(now.getFullYear()).padStart(4, "0"),
      String(now.getMonth() + 1).padStart(2, "0"),
      String(now.getDate()).padStart(2, "0"),
    ].join("-");

    await renderCreate();
    await fireEvent.changeText(screen.getByTestId("task-form-title"), "Task");
    await fireEvent.press(screen.getByTestId("task-form-dueDate-open"));
    await fireEvent.press(
      screen.getByTestId(`task-form-dueDate-day-${dueDate}`),
    );
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ dueDate }),
      ),
    );
  });

  it("allows selecting multiple categories", async () => {
    mockCategoriesApi.list.mockResolvedValueOnce({
      items: [
        {
          id: "cat-1",
          name: "Work",
          color: null,
          taskCount: 0,
          createdAt: "2026-12-07T10:00:00.000Z",
          updatedAt: "2026-12-07T10:00:00.000Z",
        },
        {
          id: "cat-2",
          name: "Personal",
          color: null,
          taskCount: 0,
          createdAt: "2026-12-07T10:00:00.000Z",
          updatedAt: "2026-12-07T10:00:00.000Z",
        },
      ],
      nextCursor: null,
    });
    mockApi.create.mockResolvedValue(task({ id: "new-task" }));

    await renderCreate();
    await fireEvent.changeText(screen.getByTestId("task-form-title"), "Task");
    await fireEvent.press(screen.getByTestId("task-form-categories-option-cat-1"));
    await fireEvent.press(screen.getByTestId("task-form-categories-option-cat-2"));
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ categoryIds: ["cat-1", "cat-2"] }),
      ),
    );
  });

  it("prevents duplicate submissions while pending", async () => {
    let resolveCreate!: (value: Task) => void;
    mockApi.create.mockReturnValue(
      new Promise<Task>((resolve) => {
        resolveCreate = resolve;
      }),
    );

    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("task-form-title"), "Task");
    await fireEvent.press(screen.getByTestId("task-form-submit"));
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    expect(mockApi.create).toHaveBeenCalledTimes(1);

    resolveCreate(task({ id: "new-task" }));
    await waitFor(() => expect(router?.back).toHaveBeenCalled());
  });
});

describe("TaskFormScreen edit", () => {
  it("loads the task and sends only changed fields", async () => {
    mockApi.get.mockResolvedValue(task());
    mockApi.update.mockResolvedValue(task({ title: "Renamed" }));

    await renderEdit();

    await waitFor(() => {
      expect(screen.getByTestId("task-form-title").props.value).toBe(
        "Original title",
      );
      expect(
        screen.getByTestId("task-form-dueDate-value").props.children,
      ).toBe("۱۹ آذر ۱۴۰۵");
    });

    await fireEvent.changeText(screen.getByTestId("task-form-title"), "Renamed");
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.update).toHaveBeenCalledWith("task-1", {
        title: "Renamed",
      }),
    );
    expect(router?.back).toHaveBeenCalled();
  });

  it("marks a task done through the status control", async () => {
    mockApi.get.mockResolvedValue(task());
    mockApi.update.mockResolvedValue(task({ status: "DONE" }));

    await renderEdit();

    await waitFor(() =>
      expect(screen.getByTestId("task-form-status-DONE")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("task-form-status-DONE"));
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    await waitFor(() =>
      expect(mockApi.update).toHaveBeenCalledWith("task-1", {
        status: "DONE",
      }),
    );
  });

  it("confirms deletion and moves the task to Trash", async () => {
    mockApi.get.mockResolvedValue(task());
    mockApi.remove.mockResolvedValue(undefined);

    await renderEdit();

    await waitFor(() => expect(screen.getByTestId("task-delete")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("task-delete"));

    expect(screen.getByTestId("task-delete-dialog")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("task-delete-dialog-confirm"));

    await waitFor(() => expect(mockApi.remove).toHaveBeenCalledWith("task-1"));
    expect(router?.back).toHaveBeenCalled();
  });

  it("shows a not-found state for a missing task", async () => {
    const { PersonalStoreError } = jest.requireActual("../../src/lib/personal-store-error");
    mockApi.get.mockRejectedValue(
      new PersonalStoreError(404, "NOT_FOUND", "Task not found"),
    );

    await renderEdit();

    await waitFor(() =>
      expect(screen.getByText("این کار دیگر وجود ندارد.")).toBeTruthy(),
    );
  });
});
