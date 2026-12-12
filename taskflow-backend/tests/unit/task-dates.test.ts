import { describe, expect, it } from "vitest";

import {
  dateOnlyToUtcDate,
  dateToDateOnly,
  isValidDateOnly,
  todayInTimeZone,
} from "../../src/modules/tasks/task-dates";

describe("task date helpers", () => {
  it.each(["2026-12-10", "2024-02-29", "1999-12-31", "2000-02-29"])(
    "accepts valid date-only value %s",
    (value) => {
      expect(isValidDateOnly(value)).toBe(true);
    },
  );

  it.each([
    "2026-02-29",
    "2026-13-01",
    "2026-00-10",
    "2026-12-00",
    "2026-12-32",
    "2026-12-10T00:00:00.000Z",
    "12/10/2026",
    "2026-1-1",
    "",
  ])("rejects invalid date-only value %s", (value) => {
    expect(isValidDateOnly(value)).toBe(false);
  });

  it("converts a date-only value to UTC midnight without local shifting", () => {
    const date = dateOnlyToUtcDate("2026-12-10");

    expect(date.toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("formats a stored date as YYYY-MM-DD using UTC fields", () => {
    expect(dateToDateOnly(new Date("2026-12-10T00:00:00.000Z"))).toBe(
      "2026-12-10",
    );
  });

  it("computes today in the user timezone rather than the server timezone", () => {
    const instant = new Date("2026-12-10T21:30:00.000Z");

    expect(todayInTimeZone("Asia/Tehran", instant)).toBe("2026-12-11");
    expect(todayInTimeZone("America/New_York", instant)).toBe("2026-12-10");
  });

  it("falls back safely for an invalid timezone", () => {
    const instant = new Date("2026-12-10T21:30:00.000Z");

    expect(todayInTimeZone("Not/AZone", instant)).toBe("2026-12-11");
  });
});
