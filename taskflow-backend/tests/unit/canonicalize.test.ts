import { describe, expect, it } from "vitest";

import { canonicalizeText } from "../../src/modules/categories/canonicalize";

describe("canonicalizeText", () => {
  it.each([
    ["Work", "work"],
    ["WORK", "work"],
    ["  Deep   Work  ", "deep work"],
    ["R&D", "r&d"],
    ["100%", "100%"],
    ["a_b", "a_b"],
    ["😀", "😀"],
  ])("normalizes Latin and punctuation %j", (input, expected) => {
    expect(canonicalizeText(input)).toBe(expected);
  });

  it.each([
    ["كاري", "کاری"],
    ["ي", "ی"],
    ["ى", "ی"],
    ["ك", "ک"],
    ["۱۲۳", "123"],
    ["١٢٣", "123"],
    ["کار‌ها", "کارها"],
    ["مُحَمَّد", "محمد"],
    ["مـــد", "مد"],
    ["a\u200cb", "ab"],
    ["a\u200db", "ab"],
    ["Ａ", "a"],
    ["ﬁ", "fi"],
  ])("normalizes Persian/Arabic variants %j", (input, expected) => {
    expect(canonicalizeText(input)).toBe(expected);
  });

  it.each(["", "   ", "ً", "\u200c", "\u200d", "\u0640"])(
    "returns an empty key for %j",
    (input) => {
      expect(canonicalizeText(input)).toBe("");
    },
  );
});
