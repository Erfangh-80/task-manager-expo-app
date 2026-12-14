import {
  validateDisplayName,
  validateTimezone,
} from "../../src/features/auth/validation";

describe("display-name validation", () => {
  it("trims and requires 1 through 50 code points", () => {
    expect(validateDisplayName("  Ada  ")).toBeNull();
    expect(validateDisplayName("   ")).toBe("auth.errors.displayNameRequired");
    expect(validateDisplayName("😀".repeat(50))).toBeNull();
    expect(validateDisplayName("😀".repeat(51))).toBe("auth.errors.displayNameTooLong");
  });
});

describe("timezone validation", () => {
  it("accepts blank optional input and valid IANA timezone identifiers", () => {
    expect(validateTimezone("   ")).toBeNull();
    expect(validateTimezone("Asia/Tehran")).toBeNull();
    expect(validateTimezone(" Europe/Berlin ")).toBeNull();
  });

  it("rejects values that are not recognized IANA timezones", () => {
    expect(validateTimezone("Mars/Olympus")).toBe("auth.errors.timezoneInvalid");
  });
});
