import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CategoryMultiSelect } from "../../src/features/tasks/components/CategoryMultiSelect";
import {
  TaskFilters,
  type TaskFilterSelection,
} from "../../src/features/tasks/components/TaskFilters";
import type { Category } from "../../src/features/categories/types";
import { I18nProvider } from "../../src/i18n/I18nProvider";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

const categories: Category[] = [
  {
    id: "cat-work",
    name: "Work",
    color: null,
    taskCount: 0,
    createdAt: "2026-12-12T10:00:00.000Z",
    updatedAt: "2026-12-12T10:00:00.000Z",
  },
];

function filters(overrides: Partial<TaskFilterSelection> = {}): TaskFilterSelection {
  return {
    status: null,
    priority: null,
    categoryId: null,
    dueDate: "",
    dueFrom: "",
    dueTo: "",
    today: false,
    overdue: false,
    sort: "default",
    ...overrides,
  };
}

function currentMonthDate(day: number): string {
  const now = new Date();
  return `${String(now.getFullYear()).padStart(4, "0")}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function filterProps(
  overrides: { appliedFilters?: TaskFilterSelection } = {},
) {
  return {
    searchText: "",
    onSearchChange: jest.fn(),
    onSearchClear: jest.fn(),
    appliedFilters: filters(),
    categories,
    categoriesStatus: "success" as const,
    onRetryCategories: jest.fn(),
    onApplyFilters: jest.fn(),
    onResetFilters: jest.fn(),
    ...overrides,
  };
}

async function renderFilters(
  overrides: { appliedFilters?: TaskFilterSelection } = {},
  mode: "light" | "dark" = "light",
) {
  return render(
    <ThemeProvider initialMode={mode}>
      <I18nProvider>
        <TaskFilters {...filterProps(overrides)} />
      </I18nProvider>
    </ThemeProvider>,
  );
}

function pressableStyle(testID: string) {
  const style = screen.getByTestId(testID).props.style;
  return StyleSheet.flatten(
    typeof style === "function" ? style({ pressed: false }) : style,
  );
}

function renderCategoryMultiSelect() {
  return render(
    <ThemeProvider initialMode="dark">
      <I18nProvider>
        <CategoryMultiSelect
          categories={categories}
          selectedIds={["cat-work"]}
          onToggle={jest.fn()}
          status="success"
          onRetry={jest.fn()}
          testID="category-select"
        />
      </I18nProvider>
    </ThemeProvider>,
  );
}

describe("task filter disclosure and selected states", () => {
  it("keeps search and a compact filter trigger visible while advanced controls are collapsed", async () => {
    await renderFilters();

    expect(screen.getByTestId("tasks-search")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: false,
      selected: false,
    });
    expect(screen.queryByTestId("tasks-status-all")).toBeNull();
    expect(screen.queryByTestId("tasks-priority-any")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-category-cat-work")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-today")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-overdue")).toBeNull();
    expect(screen.queryByTestId("tasks-sort")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-apply")).toBeNull();
  });

  it("reveals secondary filters and applies sort changes only when confirmed", async () => {
    const props = filterProps();
    await render(
      <ThemeProvider initialMode="light">
        <I18nProvider>
          <TaskFilters {...props} />
        </I18nProvider>
      </ThemeProvider>,
    );

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    expect(screen.getByTestId("tasks-filter-category-cat-work")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-today")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-overdue")).toBeTruthy();
    expect(screen.getByTestId("tasks-sort")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: true,
      selected: false,
    });

    await fireEvent.press(screen.getByTestId("tasks-sort"));
    expect(props.onApplyFilters).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));
    expect(props.onApplyFilters).toHaveBeenCalledWith(
      expect.objectContaining({ sort: "dueDate" }),
    );
  });

  it("applies an exact date selected from the localized calendar as Gregorian date-only", async () => {
    const props = filterProps();
    await render(
      <ThemeProvider initialMode="light">
        <I18nProvider>
          <TaskFilters {...props} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const dueDate = currentMonthDate(10);
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-filter-dueDate-open"));
    await fireEvent.press(screen.getByTestId(`tasks-filter-dueDate-day-${dueDate}`));
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    expect(props.onApplyFilters).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate, dueFrom: "", dueTo: "" }),
    );
  });

  it("applies an inclusive date range selected from localized calendars as Gregorian values", async () => {
    const props = filterProps();
    await render(
      <ThemeProvider initialMode="light">
        <I18nProvider>
          <TaskFilters {...props} />
        </I18nProvider>
      </ThemeProvider>,
    );

    const dueFrom = currentMonthDate(1);
    const dueTo = currentMonthDate(2);
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-filter-dueFrom-open"));
    await fireEvent.press(screen.getByTestId(`tasks-filter-dueFrom-day-${dueFrom}`));
    await fireEvent.press(screen.getByTestId("tasks-filter-dueTo-open"));
    await fireEvent.press(screen.getByTestId(`tasks-filter-dueTo-day-${dueTo}`));
    await fireEvent.press(screen.getByTestId("tasks-filter-apply"));

    expect(props.onApplyFilters).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: "", dueFrom, dueTo }),
    );
  });

  it("shows an active-filter indicator and count for applied secondary filters", async () => {
    await renderFilters({ appliedFilters: filters({ today: true }) });

    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: false,
      selected: true,
    });
    expect(screen.getByTestId("tasks-filter-count-value").props.children).toBe(1);

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    expect(screen.getByTestId("tasks-filter-today").props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it("keeps unapplied filter drafts if the sheet is dismissed and reopened", async () => {
    await renderFilters();

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    await fireEvent.press(screen.getByTestId("tasks-status-TODO"));
    expect(screen.getByTestId("tasks-status-TODO").props.accessibilityState).toEqual({
      selected: true,
    });

    await fireEvent.press(screen.getByTestId("tasks-filter-dismiss"));
    expect(screen.queryByTestId("tasks-status-TODO")).toBeNull();

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));
    expect(screen.getByTestId("tasks-status-TODO").props.accessibilityState).toEqual({
      selected: true,
    });
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("uses a soft but clear selected filter state in %s theme", async (mode, colors) => {
    await renderFilters({ appliedFilters: filters({ status: "DONE" }) }, mode);
    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    const status = screen.getByTestId("tasks-status-DONE");
    expect(status.props.accessibilityState).toEqual({ selected: true });
    expect(pressableStyle("tasks-status-DONE")).toMatchObject({
      backgroundColor: colors.primarySoft,
      borderColor: colors.primaryMuted,
    });
  });

  it("keeps category selection perceivable with a soft surface and a checked box", async () => {
    await renderCategoryMultiSelect();

    const option = screen.getByTestId("category-select-option-cat-work");
    expect(option.props.accessibilityState).toMatchObject({ checked: true });
    expect(pressableStyle("category-select-option-cat-work")).toMatchObject({
      backgroundColor: darkColors.primarySoft,
      borderColor: darkColors.primaryMuted,
    });
    expect(screen.getByText("✓")).toBeTruthy();
  });

  it("uses a native-supported category heading while preserving individual checkbox semantics", async () => {
    await renderCategoryMultiSelect();

    const container = screen.getByTestId("category-select");
    const option = screen.getByTestId("category-select-option-cat-work");

    expect(container.props.accessibilityRole).toBeUndefined();
    expect(screen.getByRole("header")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Work", checked: true })).toBe(option);
  });
});
