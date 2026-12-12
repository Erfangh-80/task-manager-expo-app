import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { CategoryMultiSelect } from "../../src/features/tasks/components/CategoryMultiSelect";
import { TaskFilters } from "../../src/features/tasks/components/TaskFilters";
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

function filterProps(overrides: Record<string, unknown> = {}) {
  return {
    searchText: "",
    onSearchChange: jest.fn(),
    onSearchClear: jest.fn(),
    status: null,
    onStatusChange: jest.fn(),
    priority: null,
    onPriorityChange: jest.fn(),
    categoryId: null,
    categories,
    categoriesStatus: "success" as const,
    onCategoryChange: jest.fn(),
    onRetryCategories: jest.fn(),
    dueDate: "",
    dueFrom: "",
    dueTo: "",
    onDueDateChange: jest.fn(),
    onDueFromChange: jest.fn(),
    onDueToChange: jest.fn(),
    today: false,
    overdue: false,
    onTodayToggle: jest.fn(),
    onOverdueToggle: jest.fn(),
    sort: "default" as const,
    onSortCycle: jest.fn(),
    onClearAll: jest.fn(),
    ...overrides,
  };
}

async function renderFilters(
  overrides: Record<string, unknown> = {},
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
  it("keeps the common status/priority controls visible and collapses secondary controls", async () => {
    await renderFilters();

    expect(screen.getByTestId("tasks-status-all")).toBeTruthy();
    expect(screen.getByTestId("tasks-priority-any")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(screen.queryByTestId("tasks-filter-category-cat-work")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-today")).toBeNull();
    expect(screen.queryByTestId("tasks-filter-overdue")).toBeNull();
    expect(screen.queryByTestId("tasks-sort")).toBeNull();
    expect(screen.queryByTestId("tasks-clear-filters")).toBeNull();
  });

  it("reveals secondary filters and sorting without dropping their actions", async () => {
    const props = filterProps();
    await renderFilters(props);

    await fireEvent.press(screen.getByTestId("tasks-filter-advanced-toggle"));

    expect(screen.getByTestId("tasks-filter-category-cat-work")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-today")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-overdue")).toBeTruthy();
    expect(screen.getByTestId("tasks-sort")).toBeTruthy();
    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: true,
    });

    await fireEvent.press(screen.getByTestId("tasks-sort"));
    expect(props.onSortCycle).toHaveBeenCalledTimes(1);
  });

  it("opens the panel when a less-used filter is already active", async () => {
    await renderFilters({ today: true });

    expect(screen.getByTestId("tasks-filter-advanced-toggle").props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(screen.getByTestId("tasks-filter-today").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId("tasks-clear-filters")).toBeTruthy();
  });

  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("uses a soft but clear selected filter state in %s theme", async (mode, colors) => {
    await renderFilters({ status: "DONE" }, mode);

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
    expect(
      screen.getByRole("checkbox", { name: "Work", checked: true }),
    ).toBe(option);
  });
});
