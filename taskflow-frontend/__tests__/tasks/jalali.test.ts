import {
  formatJalaliDate,
  formatJalaliInstant,
  gregorianToJalali,
  isValidGregorianDateOnly,
  parseJalaliDateInput,
  formatJalaliInput,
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

describe("Jalali date input conversion", () => {
  it("round-trips Gregorian dates through padded Jalali input", () => {
    expect(formatJalaliInput("2026-12-10", "fa")).toBe("۱۴۰۵/۰۹/۱۹");
    expect(formatJalaliInput("2026-12-10", "en")).toBe("1405/09/19");
    expect(parseJalaliDateInput("1405/09/19")).toBe("2026-12-10");
  });

  it("accepts Persian and Arabic digits and common separators", () => {
    expect(parseJalaliDateInput("۱۴۰۳/۰۱/۰۱")).toBe("2024-03-20");
    expect(parseJalaliDateInput("١٤٠٣-١٢-٣٠")).toBe("2025-03-20");
  });

  it.each(["1405/13/01", "1405/07/31", "1404/12/30", "1405/09/00", "bad"])(
    "rejects invalid Jalali input %s",
    (value) => {
      expect(parseJalaliDateInput(value)).toBeNull();
    },
  );

  it("formats and parses leap-day boundaries consistently", () => {
    expect(parseJalaliDateInput("1399/12/30")).toBe("2021-03-20");
    expect(parseJalaliDateInput("1400/12/30")).toBeNull();
    expect(formatJalaliInput("2021-03-20", "en")).toBe("1399/12/30");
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
