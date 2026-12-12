import {
  formatJalaliDate,
  formatJalaliInstant,
  gregorianToJalali,
  isValidGregorianDateOnly,
  todayGregorianDateOnly,
} from "../../src/features/tasks/jalali";

describe("Gregorian validation", () => {
  it.each(["2026-12-10", "2024-02-29", "1999-12-31"])( 
    "accepts valid date-only %s",
    (value) => {
      expect(isValidGregorianDateOnly(value)).toBe(true);
    },
  );

  it.each([
    "2026-02-29",
    "2026-13-01",
    "2026-12-32",
    "2026-12-10T00:00:00.000Z",
    "12/10/2026",
    "",
  ])("rejects invalid date-only %s", (value) => {
    expect(isValidGregorianDateOnly(value)).toBe(false);
  });

  it("formats today using local calendar fields", () => {
    const now = new Date(2026, 11, 10, 23, 30);

    expect(todayGregorianDateOnly(now)).toBe("2026-12-10");
  });
});

describe("Gregorian to Jalali conversion", () => {
  it("converts Nowruz boundaries", () => {
    expect(gregorianToJalali(2024, 3, 20)).toEqual({
      year: 1403,
      month: 1,
      day: 1,
    });
    expect(gregorianToJalali(2025, 3, 20)).toEqual({
      year: 1403,
      month: 12,
      day: 30,
    });
    expect(gregorianToJalali(2025, 3, 21)).toEqual({
      year: 1404,
      month: 1,
      day: 1,
    });
  });

  it("converts a mid-year date", () => {
    expect(gregorianToJalali(2026, 12, 10)).toEqual({
      year: 1405,
      month: 9,
      day: 19,
    });
  });
});

describe("Jalali formatting", () => {
  it("formats Persian month names and digits", () => {
    expect(formatJalaliDate("2026-12-10", "fa")).toBe("۱۹ آذر ۱۴۰۵");
  });

  it("formats English transliterated month names", () => {
    expect(formatJalaliDate("2026-12-10", "en")).toBe("19 Azar 1405");
  });

  it("returns an empty string for invalid input", () => {
    expect(formatJalaliDate("2026-02-30", "fa")).toBe("");
  });

  it("formats an instant for Trash display", () => {
    expect(formatJalaliInstant("2026-12-10T10:00:00.000Z", "fa")).toMatch(
      /۱۴۰۵/,
    );
  });
});
