import { render, screen } from "@testing-library/react-native";
import { afterEach, describe, expect, it, jest } from "@jest/globals";

import { I18nProvider } from "../../src/i18n/I18nProvider";
import { TaskRow } from "../../src/features/tasks/components/TaskRow";
import type { Task } from "../../src/features/tasks/types";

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

async function renderRow(task: Task, timeZone?: string) {
  return render(
    <TaskRow
      task={task}
      timeZone={timeZone}
      onPress={jest.fn()}
    />,
    { wrapper: I18nProvider },
  );
}

afterEach(() => {
  jest.useRealTimers();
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
