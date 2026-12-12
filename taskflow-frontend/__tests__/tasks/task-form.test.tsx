import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";

import { I18nProvider } from "../../src/i18n/I18nProvider";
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

jest.mock("../../src/features/tasks/api/tasks-api", () => ({
  createTasksApi: () => mockApi,
}));

jest.mock("../../src/features/categories/api/categories-api", () => ({
  createCategoriesApi: () => mockCategoriesApi,
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: jest.fn() }),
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

function renderCreate() {
  return render(<TaskFormScreen mode="create" />, { wrapper: I18nProvider });
}

function renderEdit() {
  return render(<TaskFormScreen mode="edit" taskId="task-1" />, {
    wrapper: I18nProvider,
  });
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

  it("rejects an invalid due date", async () => {
    await renderCreate();

    await fireEvent.changeText(screen.getByTestId("task-form-title"), "Task");
    await fireEvent.changeText(
      screen.getByTestId("task-form-dueDate"),
      "2026-02-30",
    );
    await fireEvent.press(screen.getByTestId("task-form-submit"));

    expect(
      screen.getByText("تاریخ معتبری به قالب YYYY-MM-DD وارد کنید."),
    ).toBeTruthy();
    expect(mockApi.create).not.toHaveBeenCalled();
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

    await waitFor(() =>
      expect(screen.getByTestId("task-form-title").props.value).toBe(
        "Original title",
      ),
    );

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
    const { ApiError } = jest.requireActual("../../src/lib/api-client");
    mockApi.get.mockRejectedValue(
      new ApiError(404, "NOT_FOUND", "Task not found"),
    );

    await renderEdit();

    await waitFor(() =>
      expect(screen.getByText("این کار دیگر وجود ندارد.")).toBeTruthy(),
    );
  });
});
