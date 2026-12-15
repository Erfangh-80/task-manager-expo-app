import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CategoriesScreen } from "../../src/features/categories/screens/CategoriesScreen";
import { CategoryFormScreen } from "../../src/features/categories/screens/CategoryFormScreen";
import { CategoryTasksPreview } from "../../src/features/categories/screens/CategoryTasksPreview";
import type { Task } from "../../src/features/tasks/types";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";

jest.mock("../../src/features/notifications/sync-stored-task-reminders", () => ({
  syncStoredTaskReminders: jest.fn().mockResolvedValue(undefined),
}));

const mockCategoryApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};
const mockTasksApi = {
  listCategoryTasks: jest.fn(),
};

const category = {
  id: "cat-1",
  name: "Work",
  color: null,
  taskCount: 2,
  createdAt: "2026-12-10T12:00:00.000Z",
  updatedAt: "2026-12-11T12:00:00.000Z",
};

const tasks: Task[] = [
  {
    id: "task-1",
    title: "Prepare review",
    description: "Draft the notes",
    status: "TODO",
    priority: "HIGH",
    completedAt: null,
    dueDate: "2026-12-20",
    categoryIds: ["cat-1"],
    categories: [{ id: "cat-1", name: "Work", color: null }],
    createdAt: "2026-12-10T12:00:00.000Z",
    updatedAt: "2026-12-11T12:00:00.000Z",
    deletedAt: null,
  },
  {
    id: "task-2",
    title: "Archived task",
    description: null,
    status: "DONE",
    priority: "LOW",
    completedAt: "2026-12-09T12:00:00.000Z",
    dueDate: null,
    categoryIds: ["cat-1", "cat-2"],
    categories: [
      { id: "cat-1", name: "Work", color: null },
      { id: "cat-2", name: "Personal", color: null },
    ],
    createdAt: "2026-12-09T12:00:00.000Z",
    updatedAt: "2026-12-10T12:00:00.000Z",
    deletedAt: "2026-12-11T12:00:00.000Z",
  },
];

const router = (globalThis as unknown as {
  __routerMock: { back: jest.Mock; push: jest.Mock };
}).__routerMock;

const store = createTestPersonalStore({
  listCategories: (params) => mockCategoryApi.list(params),
  getCategory: (id) => mockCategoryApi.get(id),
  createCategory: (input) => mockCategoryApi.create(input),
  updateCategory: (id, input) => mockCategoryApi.update(id, input),
  deleteCategory: (id) => mockCategoryApi.remove(id),
  listCategoryTasks: (categoryId, page, pageSize) => mockTasksApi.listCategoryTasks(categoryId, page, pageSize),
});
const wrapper = withPersonalStore(store);

async function renderWithProviders(node: React.ReactElement) {
  return render(node, { wrapper });
}

describe("category task count preview and destructive confirmation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCategoryApi.list.mockResolvedValue({ items: [category], nextCursor: null });
    mockCategoryApi.get.mockResolvedValue(category);
    mockCategoryApi.create.mockResolvedValue(category);
    mockCategoryApi.update.mockResolvedValue(category);
    mockCategoryApi.remove.mockResolvedValue(undefined);
    mockTasksApi.listCategoryTasks.mockResolvedValue({
      items: tasks,
      page: 1,
      pageSize: 50,
      total: tasks.length,
    });
  });

  it("shows the exact count in the category row and opens a category-scoped read-only preview", async () => {
    const categoriesView = await renderWithProviders(<CategoriesScreen />);

    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());
    expect(screen.getByTestId("category-task-count-cat-1").props.accessibilityLabel)
      .toContain("2");

    await fireEvent.press(screen.getByTestId("category-task-count-cat-1"));

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/(app)/categories/[categoryId]/tasks",
      params: { categoryId: "cat-1" },
    });

    await categoriesView.unmount();
    await renderWithProviders(<CategoryTasksPreview categoryId="cat-1" />);
    await waitFor(() =>
      expect(mockTasksApi.listCategoryTasks).toHaveBeenCalledWith(
        "cat-1", 1, 50,
      ),
    );
    expect(screen.getByText("Prepare review")).toBeTruthy();
    expect(screen.getByText("Archived task")).toBeTruthy();
    expect(screen.queryByTestId("task-delete")).toBeNull();
  });

  it("shows the exact cascade warning on the read-only review, including trashed and shared tasks", async () => {
    await renderWithProviders(
      <CategoryTasksPreview categoryId="cat-1" reviewDeletion />,
    );

    await waitFor(() =>
      expect(screen.getByTestId("category-tasks-delete-warning")).toBeTruthy(),
    );
    expect(screen.getByText(/همه 2 کار فهرست‌شده برای همیشه حذف می‌شوند/)).toBeTruthy();
    expect(screen.getByText(/کارهای سطل زباله/)).toBeTruthy();
    expect(screen.getByText(/دسته‌بندی‌های دیگر/)).toBeTruthy();
    expect(screen.getByTestId("category-task-task-2")).toBeTruthy();
    expect(screen.queryByTestId("task-delete")).toBeNull();
  });

  it("shows an explicit permanent-delete warning, exact count, and review action before deletion", async () => {
    await renderWithProviders(
      <CategoryFormScreen mode="edit" categoryId="cat-1" />,
    );

    await waitFor(() => expect(screen.getByTestId("category-delete")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("category-delete"));

    expect(screen.getByText(/2 کار/)).toBeTruthy();
    expect(screen.getByText(/همه 2 کار برای همیشه حذف می‌شوند/)).toBeTruthy();
    expect(screen.getByTestId("category-delete-review")).toBeTruthy();
    expect(mockCategoryApi.remove).not.toHaveBeenCalled();
  });

  it("opens a read-only review from confirmation without deleting category data", async () => {
    await renderWithProviders(
      <CategoryFormScreen mode="edit" categoryId="cat-1" />,
    );

    await waitFor(() => expect(screen.getByTestId("category-delete")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("category-delete"));
    await fireEvent.press(screen.getByTestId("category-delete-review"));

    expect(router.push).toHaveBeenCalledWith({
      pathname: "/(app)/categories/[categoryId]/tasks",
      params: { categoryId: "cat-1", review: "delete" },
    });
    expect(mockCategoryApi.remove).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
  });

  it("returns to the category list after successful hard deletion for its focus refresh", async () => {
    await renderWithProviders(
      <CategoryFormScreen mode="edit" categoryId="cat-1" />,
    );

    await waitFor(() => expect(screen.getByTestId("category-delete")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("category-delete"));
    await fireEvent.press(screen.getByTestId("category-delete-dialog-confirm"));

    await waitFor(() => expect(mockCategoryApi.remove).toHaveBeenCalledWith("cat-1"));
    expect(router.back).toHaveBeenCalled();
  });

  it("shows deletion errors and preserves the confirmation without navigating", async () => {
    mockCategoryApi.remove.mockRejectedValueOnce(new TypeError("Network request failed"));
    await renderWithProviders(
      <CategoryFormScreen mode="edit" categoryId="cat-1" />,
    );

    await waitFor(() => expect(screen.getByTestId("category-delete")).toBeTruthy());
    await fireEvent.press(screen.getByTestId("category-delete"));
    await fireEvent.press(screen.getByTestId("category-delete-dialog-confirm"));

    await waitFor(() => expect(screen.getByTestId("category-delete-dialog")).toBeTruthy());
    expect(router.back).not.toHaveBeenCalled();
  });

  it("shows loading, empty, and failure states in the task preview", async () => {
    mockTasksApi.listCategoryTasks.mockImplementationOnce(() => new Promise(() => undefined));
    const loadingView = await renderWithProviders(<CategoryTasksPreview categoryId="cat-1" />);
    expect(loadingView.getByTestId("category-tasks-loading")).toBeTruthy();
    await loadingView.unmount();

    mockTasksApi.listCategoryTasks.mockResolvedValueOnce({
      items: [], page: 1, pageSize: 50, total: 0,
    });
    const emptyView = await renderWithProviders(<CategoryTasksPreview categoryId="cat-1" />);
    await waitFor(() => expect(emptyView.getByTestId("category-tasks-empty")).toBeTruthy());
    await emptyView.unmount();

    mockTasksApi.listCategoryTasks.mockRejectedValueOnce(new TypeError("Network request failed"));
    const errorView = await renderWithProviders(<CategoryTasksPreview categoryId="cat-1" />);
    await waitFor(() => expect(errorView.getByTestId("category-tasks-error")).toBeTruthy());
  });
});
