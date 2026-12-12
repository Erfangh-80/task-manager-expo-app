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

  it("caps the title at 200 code points", () => {
    expect(validateTaskTitle("a".repeat(200))).toBeNull();
    expect(validateTaskTitle("a".repeat(201))).toBe(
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
    expect(validateTaskDescription("a".repeat(5001))).toBe(
      "tasks.errors.descriptionTooLong",
    );
    expect(validateTaskDescription("bad\u0000value")).toBe(
      "tasks.errors.descriptionInvalid",
    );
  });

  it("accepts an empty or real due date and rejects invalid calendars", () => {
    expect(validateTaskDueDate("")).toBeNull();
    expect(validateTaskDueDate("2024-02-29")).toBeNull();
    expect(validateTaskDueDate("2026-02-29")).toBe(
      "tasks.errors.dueDateInvalid",
    );
    expect(validateTaskDueDate("2026-12-10T00:00:00.000Z")).toBe(
      "tasks.errors.dueDateInvalid",
    );
  });
});
