import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { CategoryFormScreen } from "../../src/features/categories/screens/CategoryFormScreen";
import type { Category } from "../../src/features/categories/types";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";
import { PersonalStoreError } from "../../src/lib/personal-store-error";

jest.mock("../../src/features/notifications/sync-stored-task-reminders", () => ({
  syncStoredTaskReminders: jest.fn().mockResolvedValue(undefined),
}));

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

const work: Category = {
  id: "cat-1",
  name: "Work",
  color: "#0F766E",
  taskCount: 0,
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

const store = createTestPersonalStore({
  getCategory: (id) => mockApi.get(id),
  deleteCategory: (id) => mockApi.remove(id),
});
const wrapper = withPersonalStore(store);

async function openEditAndDeleteDialog(category: Category = work) {
  mockApi.get.mockResolvedValueOnce(category);
  await render(<CategoryFormScreen mode="edit" categoryId="cat-1" />, { wrapper });

  await waitFor(() =>
    expect(screen.getByTestId("category-form-name")).toHaveDisplayValue("Work"),
  );

  await fireEvent.press(screen.getByTestId("category-delete"));

  await waitFor(() =>
    expect(screen.getByTestId("category-delete-dialog")).toBeTruthy(),
  );
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
  jest.requireMock("../../src/features/notifications/sync-stored-task-reminders").syncStoredTaskReminders.mockClear();
});

describe("delete category confirmation", () => {
  it("shows the exact zero count before confirming category deletion", async () => {
    await openEditAndDeleteDialog();

    expect(screen.getByText(/به 0 کار پیوند دارد/)).toBeTruthy();
  });

  it("warns that every associated task will be permanently deleted and can be reviewed", async () => {
    await openEditAndDeleteDialog({ ...work, taskCount: 3 });

    expect(screen.getByText(/همه 3 کار برای همیشه حذف می‌شوند/)).toBeTruthy();
    expect(screen.getByTestId("category-delete-review")).toBeTruthy();
  });

  it("cancels without sending a request", async () => {
    await openEditAndDeleteDialog();

    await fireEvent.press(screen.getByTestId("category-delete-dialog-cancel"));

    await waitFor(() =>
      expect(screen.queryByTestId("category-delete-dialog")).toBeNull(),
    );
    expect(mockApi.remove).not.toHaveBeenCalled();
  });

  it("deletes after confirmation and returns to the list", async () => {
    mockApi.remove.mockResolvedValueOnce(undefined);
    await openEditAndDeleteDialog();

    await fireEvent.press(screen.getByTestId("category-delete-dialog-confirm"));

    await waitFor(() => expect(mockApi.remove).toHaveBeenCalledWith("cat-1"));
    expect(jest.requireMock("../../src/features/notifications/sync-stored-task-reminders").syncStoredTaskReminders).toHaveBeenCalledWith(store);
    expect(router?.back).toHaveBeenCalled();
  });

  it("treats a 404 as already deleted and returns", async () => {
    mockApi.remove.mockRejectedValueOnce(
      new PersonalStoreError(404, "NOT_FOUND", "Missing"),
    );
    await openEditAndDeleteDialog();

    await fireEvent.press(screen.getByTestId("category-delete-dialog-confirm"));

    await waitFor(() => expect(mockApi.remove).toHaveBeenCalled());
    expect(router?.back).toHaveBeenCalled();
  });

  it("keeps the dialog open and shows a retryable error", async () => {
    mockApi.remove.mockRejectedValueOnce(
      new Error("SQLite write failed"),
    );
    await openEditAndDeleteDialog();

    await fireEvent.press(screen.getByTestId("category-delete-dialog-confirm"));

    await waitFor(() =>
      expect(screen.getByText("خطایی رخ داد. دوباره تلاش کنید.")).toBeTruthy(),
    );
    expect(screen.getByTestId("category-delete-dialog")).toBeTruthy();
    expect(router?.back).not.toHaveBeenCalled();
  });
});
