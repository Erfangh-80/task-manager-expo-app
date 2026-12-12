import { fireEvent, render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { I18nProvider } from "../../src/i18n/I18nProvider";
import { TaskRow } from "../../src/features/tasks/components/TaskRow";
import type { Task } from "../../src/features/tasks/types";
import { ThemeProvider } from "../../src/theme/ThemeProvider";
import { darkColors, lightColors } from "../../src/theme/tokens";

const baseTask: Task = {
  id: "task-1",
  title: "Review the release",
  description: null,
  status: "TODO",
  priority: "MEDIUM",
  completedAt: null,
  dueDate: "2026-12-11",
  categoryIds: [],
  categories: [],
  createdAt: "2026-12-07T10:00:00.000Z",
  updatedAt: "2026-12-07T10:00:00.000Z",
  deletedAt: null,
};

async function renderRow(
  task: Task,
  timeZone?: string,
  theme: "light" | "dark" = "light",
  onPress = jest.fn(),
) {
  return render(
    <ThemeProvider initialMode={theme}>
      <I18nProvider>
        <TaskRow task={task} timeZone={timeZone} onPress={onPress} />
      </I18nProvider>
    </ThemeProvider>,
  );
}

function flattenedStyle(testID: string) {
  const style = screen.getByTestId(testID).props.style;
  return StyleSheet.flatten(
    typeof style === "function" ? style({ pressed: false }) : style,
  );
}

afterEach(() => {
  jest.useRealTimers();
});

describe("TaskRow", () => {
  it("keeps task details readable in a directional card with category accents", async () => {
    const onPress = jest.fn();
    const task: Task = {
      ...baseTask,
      categoryIds: ["cat-work"],
      categories: [{ id: "cat-work", name: "Work", color: "#0F766E" }],
    };

    await renderRow(task, undefined, "light", onPress);

    expect(screen.getByText("Review the release")).toBeTruthy();
    expect(screen.getByTestId("task-row-task-1").props.accessibilityLabel).toContain(
      "برای انجام",
    );
    expect(screen.getByText("متوسط")).toBeTruthy();
    expect(screen.getByText(/سررسید/)).toBeTruthy();
    expect(screen.getByText("Work")).toBeTruthy();
    expect(flattenedStyle("task-row-title-line-task-1").flexDirection).toBe("row-reverse");
    expect(screen.getByTestId("task-category-dot-cat-work")).toHaveStyle({
      backgroundColor: "#0F766E",
    });

    await fireEvent.press(screen.getByTestId("task-row-task-1"));
    expect(onPress).toHaveBeenCalledWith("task-1");
  });
});

describe("TaskRow theme", () => {
  it.each([
    ["light", lightColors],
    ["dark", darkColors],
  ] as const)("uses semantic card surfaces in %s mode", async (mode, colors) => {
    await renderRow(baseTask, undefined, mode);

    expect(flattenedStyle("task-row-task-1")).toMatchObject({
      backgroundColor: colors.surface,
      borderColor: colors.border,
    });
  });
});

describe("TaskRow overdue date", () => {
  it("uses the account timezone rather than the device-local date", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    await renderRow(baseTask, "America/Los_Angeles");

    // It is still December 11 in Los Angeles, even though UTC has crossed into
    // December 12. A task due on the account's current date is not overdue.
    expect(screen.queryByText(/عقب‌افتاده/)).toBeNull();
  });

  it("marks a task overdue when its date precedes the account-local date", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    await renderRow({ ...baseTask, dueDate: "2026-12-10" }, "America/Los_Angeles");

    expect(screen.getByText(/عقب‌افتاده/)).toBeTruthy();
  });

  it("does not guess an overdue boundary when the account timezone is unknown", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    await renderRow(baseTask);

    expect(screen.queryByText(/عقب‌افتاده/)).toBeNull();
  });

  it("suppresses the overdue label for an invalid account timezone", async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    await renderRow(baseTask, "Invalid/Timezone");

    expect(screen.queryByText(/عقب‌افتاده/)).toBeNull();
  });
});
