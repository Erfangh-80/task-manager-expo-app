import { describe, expect, it } from "vitest";

import {
  createCategorySchema,
  listCategoriesQuerySchema,
  updateCategorySchema,
} from "../../src/modules/categories/categories.schemas";

function issuePaths(result: { success: false; error: { issues: { path: PropertyKey[] }[] } }) {
  return result.error.issues.map((issue) => issue.path.join("."));
}

describe("createCategorySchema", () => {
  it("trims the name and normalizes the color to uppercase", () => {
    const result = createCategorySchema.parse({
      name: "  Deep Work  ",
      color: "#0f766e",
    });

    expect(result).toEqual({ name: "Deep Work", color: "#0F766E" });
  });

  it("allows an omitted color", () => {
    expect(createCategorySchema.parse({ name: "Work" })).toEqual({ name: "Work" });
  });

  it.each([
    ["empty", ""],
    ["whitespace", "   "],
    ["only tashkeel", "\u064B\u064C"],
    ["only tatweel", "\u0640\u0640"],
    ["only ZWNJ", "\u200C"],
  ])("rejects a %s name", (_label, name) => {
    const result = createCategorySchema.safeParse({ name });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(issuePaths(result)).toContain("name");
    }
  });

  it("rejects a name longer than 40 code points", () => {
    const result = createCategorySchema.safeParse({ name: "a".repeat(41) });

    expect(result.success).toBe(false);
  });

  it("accepts exactly 40 code points, counting astral characters once", () => {
    expect(createCategorySchema.safeParse({ name: "😀".repeat(40) }).success).toBe(
      true,
    );
    expect(createCategorySchema.safeParse({ name: "😀".repeat(41) }).success).toBe(
      false,
    );
  });

  it("rejects unknown request fields", () => {
    expect(
      createCategorySchema.safeParse({ name: "Work", unexpected: true }).success,
    ).toBe(false);
  });

  it.each([
    ["C0 control", "Work\u0000"],
    ["C1 control", "Work\u0085"],
    ["line separator", "Work\u2028"],
    ["paragraph separator", "Work\u2029"],
    ["LTR override", "Work\u202Eevil"],
    ["bidi isolate", "Work\u2066evil\u2069"],
  ])("rejects a name containing a %s", (_label, name) => {
    expect(createCategorySchema.safeParse({ name }).success).toBe(false);
  });

  it("allows Persian ZWNJ and emoji", () => {
    expect(
      createCategorySchema.safeParse({ name: "کار\u200Cها 😀" }).success,
    ).toBe(true);
  });

  it.each([
    ["missing hash", "0F766E"],
    ["three digits", "#0F7"],
    ["alpha", "#0F766E80"],
    ["named", "teal"],
    ["bad hex", "#GGGGGG"],
  ])("rejects a color with %s", (_label, color) => {
    expect(createCategorySchema.safeParse({ name: "Work", color }).success).toBe(
      false,
    );
  });
});

describe("updateCategorySchema", () => {
  it("accepts a partial name or color update", () => {
    expect(updateCategorySchema.parse({ name: " Work " })).toEqual({
      name: "Work",
    });
    expect(updateCategorySchema.parse({ color: null })).toEqual({ color: null });
  });

  it("rejects an empty body", () => {
    expect(updateCategorySchema.safeParse({}).success).toBe(false);
  });

  it("rejects an invalid name even when color is present", () => {
    expect(
      updateCategorySchema.safeParse({ name: "   ", color: "#FFFFFF" }).success,
    ).toBe(false);
  });

  it("rejects client-supplied identity and generated fields alongside valid data", () => {
    for (const field of ["id", "userId", "nameKey", "createdAt", "updatedAt"]) {
      expect(
        updateCategorySchema.safeParse({ name: "Renamed", [field]: "unexpected" })
          .success,
      ).toBe(false);
    }
  });
});

describe("listCategoriesQuerySchema", () => {
  it("applies the default limit and trims the query", () => {
    expect(listCategoriesQuerySchema.parse({ q: "  Work  " })).toEqual({
      q: "Work",
      limit: 50,
    });
  });

  it("coerces a numeric limit", () => {
    expect(listCategoriesQuerySchema.parse({ limit: "25" }).limit).toBe(25);
  });

  it.each(["0", "101", "1.5", "abc", "-1"])("rejects limit %s", (limit) => {
    expect(listCategoriesQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it("rejects an empty cursor", () => {
    expect(listCategoriesQuerySchema.safeParse({ cursor: "" }).success).toBe(
      false,
    );
  });

  it("rejects a query longer than 100 code points", () => {
    expect(
      listCategoriesQuerySchema.safeParse({ q: "a".repeat(101) }).success,
    ).toBe(false);
  });
});
