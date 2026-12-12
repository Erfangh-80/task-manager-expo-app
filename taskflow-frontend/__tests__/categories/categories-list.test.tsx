import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CategoriesScreen } from "../../src/features/categories/screens/CategoriesScreen";
import { lightColors, radii, spacing } from "../../src/theme/tokens";
import type {
  Category,
  CategoryListResponse,
} from "../../src/features/categories/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};

jest.mock("../../src/features/categories/api/categories-api", () => ({
  createCategoriesApi: () => mockApi,
}));

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: jest.fn() }),
}));

const router = (globalThis as {
  __routerMock?: { push: jest.Mock; back: jest.Mock };
}).__routerMock;

const category = (
  id: string,
  name: string,
  color: string | null = null,
  taskCount = 0,
): Category => ({
  id,
  name,
  color,
  taskCount,
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function renderScreen() {
  return render(<CategoriesScreen />, { wrapper: I18nProvider });
}

function flattenedPressableStyle(testID: string) {
  const style = screen.getByTestId(testID).props.style;
  return StyleSheet.flatten(
    typeof style === "function" ? style({ pressed: false }) : style,
  );
}

beforeEach(() => {
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("CategoriesScreen", () => {
  it("shows a loading state and then the populated list", async () => {
    const pending = deferred<CategoryListResponse>();
    mockApi.list.mockReturnValueOnce(pending.promise);

    await renderScreen();

    expect(screen.getByTestId("categories-loading")).toBeTruthy();

    pending.resolve({ items: [category("cat-1", "Work")], nextCursor: null });

    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());
    expect(mockApi.list).toHaveBeenCalledWith(
      { q: undefined, limit: 50 },
      expect.anything(),
    );
  });

  it("matches task cards with a clear category and task-count hierarchy", async () => {
    mockApi.list.mockResolvedValueOnce({
      items: [category("cat-1", "Work", "#0F766E", 3)],
      nextCursor: null,
    });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    const card = screen.getByTestId("category-row-card-cat-1");
    expect(StyleSheet.flatten(card.props.style)).toMatchObject({
      backgroundColor: lightColors.surface,
      borderColor: lightColors.border,
      borderRadius: radii.lg,
      paddingHorizontal: spacing.sm,
    });
    expect(flattenedPressableStyle("category-task-count-cat-1")).toMatchObject({
      backgroundColor: lightColors.primarySoft,
      borderColor: lightColors.primaryMuted,
      minHeight: 48,
    });
    expect(screen.getByTestId("category-task-count-cat-1").props.accessibilityRole).toBe(
      "button",
    );
  });

  it("shows the first-run empty state and opens the create screen", async () => {
    mockApi.list.mockResolvedValueOnce({ items: [], nextCursor: null });

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("هنوز دسته‌بندی ندارید")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("categories-empty-action"));

    expect(router?.push).toHaveBeenCalledWith("/(app)/categories/new");
  });

  it("shows an error state and retries", async () => {
    mockApi.list
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      });

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByText("بارگذاری دسته‌بندی‌ها ممکن نشد")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("categories-error-retry"));

    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());
  });

  it("opens a category when its row is pressed", async () => {
    mockApi.list.mockResolvedValueOnce({
      items: [category("cat-1", "Work")],
      nextCursor: null,
    });

    await renderScreen();

    await waitFor(() =>
      expect(screen.getByTestId("category-row-cat-1")).toBeTruthy(),
    );

    await fireEvent.press(screen.getByTestId("category-row-cat-1"));

    expect(router?.push).toHaveBeenCalledWith({
      pathname: "/(app)/categories/[categoryId]",
      params: { categoryId: "cat-1" },
    });
  });

  it("shows a unique task count and opens the category-scoped task preview", async () => {
    mockApi.list.mockResolvedValueOnce({
      items: [category("cat-1", "Work", null, 3)],
      nextCursor: null,
    });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    const count = screen.getByTestId("category-task-count-cat-1");
    expect(count.props.accessibilityLabel).toContain("3");

    await fireEvent.press(count);

    expect(router?.push).toHaveBeenCalledWith({
      pathname: "/(app)/categories/[categoryId]/tasks",
      params: { categoryId: "cat-1" },
    });
  });

  it("debounces search and shows the no-results state", async () => {
    mockApi.list
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      })
      .mockResolvedValueOnce({ items: [], nextCursor: null });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("categories-search"), "zzz");

    await waitFor(
      () =>
        expect(
          screen.getByText("هیچ دسته‌بندی‌ای با جستجوی شما مطابقت ندارد"),
        ).toBeTruthy(),
      { timeout: 2000 },
    );

    expect(mockApi.list).toHaveBeenLastCalledWith(
      { q: "zzz", limit: 50 },
      expect.anything(),
    );
  });

  it("clears the search and restores the full list", async () => {
    mockApi.list
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      })
      .mockResolvedValueOnce({ items: [], nextCursor: null })
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    await fireEvent.changeText(screen.getByTestId("categories-search"), "zzz");
    await waitFor(
      () =>
        expect(
          screen.getByText("هیچ دسته‌بندی‌ای با جستجوی شما مطابقت ندارد"),
        ).toBeTruthy(),
      { timeout: 2000 },
    );

    await fireEvent.press(screen.getByTestId("categories-search-clear"));

    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());
    expect(mockApi.list).toHaveBeenLastCalledWith(
      { q: undefined, limit: 50 },
      expect.anything(),
    );
  });

  it("ignores a stale search response", async () => {
    const firstSearch = deferred<CategoryListResponse>();
    const secondSearch = deferred<CategoryListResponse>();

    mockApi.list
      .mockResolvedValueOnce({ items: [], nextCursor: null })
      .mockReturnValueOnce(firstSearch.promise)
      .mockReturnValueOnce(secondSearch.promise);

    await renderScreen();

    await fireEvent.changeText(screen.getByTestId("categories-search"), "a");
    await waitFor(() => expect(mockApi.list).toHaveBeenCalledTimes(2), {
      timeout: 2000,
    });

    await fireEvent.changeText(screen.getByTestId("categories-search"), "ab");
    await waitFor(() => expect(mockApi.list).toHaveBeenCalledTimes(3), {
      timeout: 2000,
    });

    await act(async () => {
      secondSearch.resolve({
        items: [category("cat-2", "AB result")],
        nextCursor: null,
      });
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByText("AB result")).toBeTruthy());

    await act(async () => {
      firstSearch.resolve({
        items: [category("cat-1", "A result")],
        nextCursor: null,
      });
      await Promise.resolve();
    });

    expect(screen.queryByText("A result")).toBeNull();
  });

  it("loads the next page on demand and deduplicates rows", async () => {
    mockApi.list
      .mockResolvedValueOnce({
        items: [category("cat-1", "One"), category("cat-2", "Two")],
        nextCursor: "cursor-1",
      })
      .mockResolvedValueOnce({
        items: [category("cat-2", "Two"), category("cat-3", "Three")],
        nextCursor: null,
      });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Two")).toBeTruthy());

    await act(async () => {
      fireEvent(screen.getByTestId("categories-list"), "onEndReached");
    });

    await waitFor(() => expect(screen.getByText("Three")).toBeTruthy());
    expect(mockApi.list).toHaveBeenLastCalledWith({
      q: undefined,
      limit: 50,
      cursor: "cursor-1",
    });
    expect(screen.getAllByText("Two")).toHaveLength(1);
  });

  it("supports pull-to-refresh without duplicating rows", async () => {
    mockApi.list
      .mockResolvedValueOnce({
        items: [category("cat-1", "Old")],
        nextCursor: null,
      })
      .mockResolvedValueOnce({
        items: [category("cat-1", "Old"), category("cat-2", "New")],
        nextCursor: null,
      });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Old")).toBeTruthy());

    const list = screen.getByTestId("categories-list");

    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });

    await waitFor(() => expect(screen.getByText("New")).toBeTruthy());
    expect(screen.getAllByText("Old")).toHaveLength(1);
    expect(mockApi.list).toHaveBeenLastCalledWith(
      { q: undefined, limit: 50 },
      expect.anything(),
    );
  });

  it("keeps the existing list and offers a refresh retry after a refresh error", async () => {
    mockApi.list
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      })
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        items: [category("cat-1", "Work")],
        nextCursor: null,
      });

    await renderScreen();
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    const list = screen.getByTestId("categories-list");

    await act(async () => {
      list.props.refreshControl.props.onRefresh();
    });

    await waitFor(() =>
      expect(screen.getByTestId("categories-refresh-error")).toBeTruthy(),
    );
    expect(screen.getByText("Work")).toBeTruthy();

    await fireEvent.press(screen.getByTestId("categories-refresh-error-retry"));

    await waitFor(() =>
      expect(screen.queryByTestId("categories-refresh-error")).toBeNull(),
    );
    expect(screen.getByText("Work")).toBeTruthy();
  });
});
