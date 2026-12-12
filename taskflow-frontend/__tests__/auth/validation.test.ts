import { validateDisplayName } from "../../src/features/auth/validation";

describe("display-name validation", () => {
  it("trims and requires 1 through 50 code points", () => {
    expect(validateDisplayName("  Ada  ")).toBeNull();
    expect(validateDisplayName("   ")).toBe("auth.errors.displayNameRequired");
    expect(validateDisplayName("😀".repeat(50))).toBeNull();
    expect(validateDisplayName("😀".repeat(51))).toBe("auth.errors.displayNameTooLong");
  });
});
