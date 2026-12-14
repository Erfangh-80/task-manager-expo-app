import {
  validateTaskDescription,
  validateTaskDueDate,
  validateTaskTitle,
} from "../../src/features/tasks/validation";

describe("task validation", () => {
  it("requires a visible title", () => {
    expect(validateTaskTitle("   ")).toBe("tasks.errors.titleRequired");
    expect(validateTaskTitle("\u064B")).toBe("tasks.errors.titleEmpty");
    expect(validateTaskTitle("Task")).toBeNull();
  });

  it("caps the title at 120 code points", () => {
    expect(validateTaskTitle("a".repeat(120))).toBeNull();
    expect(validateTaskTitle("a".repeat(121))).toBe(
      "tasks.errors.titleTooLong",
    );
  });

  it("rejects bidi override characters", () => {
    expect(validateTaskTitle("Task\u202Eevil")).toBe(
      "tasks.errors.titleInvalid",
    );
  });

  it("allows line breaks in the description but caps its length", () => {
    expect(validateTaskDescription("line 1\nline 2")).toBeNull();
    expect(validateTaskDescription("a".repeat(2000))).toBeNull();
    expect(validateTaskDescription("a".repeat(2001))).toBe(
      "tasks.errors.descriptionTooLong",
    );
    expect(validateTaskDescription("bad\u0000value")).toBe(
      "tasks.errors.descriptionInvalid",
    );
  });

  it("accepts an empty or valid Gregorian date-only value and rejects invalid calendars", () => {
    expect(validateTaskDueDate("")).toBeNull();
    expect(validateTaskDueDate("2024-03-20")).toBeNull();
    expect(validateTaskDueDate("2026-12-10")).toBeNull();
    expect(validateTaskDueDate("2025-02-29")).toBe(
      "tasks.errors.dueDateInvalid",
    );
    expect(validateTaskDueDate("2026-13-01")).toBe(
      "tasks.errors.dueDateInvalid",
    );
    expect(validateTaskDueDate("۱۴۰۳/۰۱/۰۱")).toBe(
      "tasks.errors.dueDateInvalid",
    );
  });
});
