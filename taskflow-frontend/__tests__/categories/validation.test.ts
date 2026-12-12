import { validateCategoryName } from "../../src/features/categories/validation";

describe("category name validation", () => {
  it("trims and enforces the approved 40-code-point maximum", () => {
    expect(validateCategoryName("  Work  ")).toBeNull();
    expect(validateCategoryName("😀".repeat(40))).toBeNull();
    expect(validateCategoryName("😀".repeat(41))).toBe("categories.errors.nameTooLong");
  });
});
