import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { canonicalizeText } from "../../src/modules/categories/canonicalize";
import {
  authHeaderFor,
  createTestCategory,
} from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
} from "../helpers/test-db";

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("category canonicalization", () => {
  it("lets the database trigger generate name_key", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await request(app)
      .post("/api/v1/categories")
      .set("Authorization", authHeaderFor(user.id))
      .send({ name: "  كاري  ۱۲۳  " });

    expect(response.status).toBe(201);

    const stored = await prisma.category.findUnique({
      where: { id: response.body.id },
    });

    expect(stored).toMatchObject({
      name: "كاري  ۱۲۳",
      nameKey: "کاری 123",
    });
  });

  it.each([
    ["NFKC width folding", "ＡＢＣ", "abc"],
    ["ligature folding", "ﬁle", "file"],
    ["Arabic Yeh", "ي", "ی"],
    ["Alef Maksura", "ى", "ی"],
    ["Arabic Kaf", "ك", "ک"],
    ["Persian digits", "۱۲۳", "123"],
    ["Arabic digits", "١٢٣", "123"],
    ["tashkeel", "مُحَمَّد", "محمد"],
    ["tatweel", "مـــد", "مد"],
    ["ZWNJ", "کار\u200Cها", "کارها"],
    ["ZWJ", "a\u200Db", "ab"],
    ["whitespace collapse", "deep   work", "deep work"],
  ])("stores the canonical key for %s", async (_label, name, expected) => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await request(app)
      .post("/api/v1/categories")
      .set("Authorization", authHeaderFor(user.id))
      .send({ name });

    expect(response.status).toBe(201);

    const stored = await prisma.category.findUnique({
      where: { id: response.body.id },
    });

    expect(stored?.nameKey).toBe(expected);
  });

  it("keeps the TypeScript mirror in parity with the database function", async () => {
    const fixtures = [
      "Work",
      "WORK",
      "  Work  ",
      "Deep   work",
      "کار",
      "كاري",
      "ي",
      "ى",
      "ك",
      "ک",
      "۱۲۳",
      "١٢٣",
      "123",
      "کار\u200Cها",
      "کارها",
      "مُحَمَّد",
      "مـــد",
      "R&D",
      "😀",
      "",
      "   ",
      "\u064B",
      "\u200C",
      "\u200D",
      "a\u200Cb",
      "a\u200Db",
      "Ａ",
      "ﬁ",
      "100%",
      "a_b",
      "back\\slash",
      "Mixed كاف و ي DIGITS ۱۲٣",
    ];

    for (const fixture of fixtures) {
      const rows = await prisma.$queryRaw<Array<{ value: string }>>`
        SELECT app_canonicalize_text(${fixture}) AS value
      `;

      expect(rows[0]?.value, `fixture ${JSON.stringify(fixture)}`).toBe(
        canonicalizeText(fixture),
      );
    }
  });

  it("enforces the unique canonical key at the database level", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "Work" });

    await expect(
      prisma.category.create({ data: { userId: user.id, name: "WORK" } }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("rejects a row whose name canonicalizes to empty at the database level", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    // The check constraint can surface as a raw database error rather than a
    // Prisma unique violation; assert that no row was created either way.
    await expect(
      prisma.category.create({ data: { userId: user.id, name: "\u0640\u200C" } }),
    ).rejects.toBeDefined();
    await expect(prisma.category.count()).resolves.toBe(0);
  });
});
