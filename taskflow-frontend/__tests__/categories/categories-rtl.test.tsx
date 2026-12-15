import { render, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CategoriesScreen } from "../../src/features/categories/screens/CategoriesScreen";
import type { Category } from "../../src/features/categories/types";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";

const mockApi = {
  list: jest.fn(),
  get: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  remove: jest.fn(),
};

const work: Category = {
  id: "cat-1",
  name: "کار",
  color: "#0F766E",
  taskCount: 0,
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
};

let locale: "fa" | "en" = "fa";
const store = createTestPersonalStore({
  listCategories: (params) => mockApi.list(params),
  getAppPreferences: async () => ({ timezone: "Asia/Tehran", locale, themeMode: null }),
});
const wrapper = withPersonalStore(store);

function renderScreen() {
  return render(<CategoriesScreen />, { wrapper });
}

beforeEach(() => {
  locale = "fa";
  Object.values(mockApi).forEach((fn) => fn.mockReset());
});

describe("categories RTL and LTR", () => {
  it("mirrors the Persian layout and text", async () => {
    mockApi.list.mockResolvedValueOnce({
      items: [work],
      nextCursor: null,
    });

    await renderScreen();

    await waitFor(() => expect(screen.getByText("کار")).toBeTruthy());

    expect(screen.getByText("دسته‌بندی‌ها")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });
    expect(screen.getByTestId("categories-search")).toHaveStyle({
      textAlign: "right",
      writingDirection: "rtl",
    });

    const rowStyle = StyleSheet.flatten(
      screen.getByTestId("category-row-cat-1").props.style,
    );
    expect(rowStyle.flexDirection).toBe("row-reverse");
  });

  it("renders the English layout left-to-right", async () => {
    locale = "en";
    mockApi.list.mockResolvedValueOnce({
      items: [{ ...work, name: "Work" }],
      nextCursor: null,
    });

    await renderScreen();

    await waitFor(() => expect(screen.getByText("Categories")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("Work")).toBeTruthy());

    expect(screen.getByText("Categories")).toHaveStyle({
      textAlign: "left",
      writingDirection: "ltr",
    });

    const rowStyle = StyleSheet.flatten(
      screen.getByTestId("category-row-cat-1").props.style,
    );
    expect(rowStyle.flexDirection).toBe("row");
  });
});
