import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../src/app";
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

function postCategory(body: unknown, userId?: string) {
  const requestBuilder = request(app).post("/api/v1/categories");
  if (userId) {
    requestBuilder.set("Authorization", authHeaderFor(userId));
  }
  return requestBuilder.send(body as object);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/categories", () => {
  it("requires authentication", async () => {
    const response = await postCategory({ name: "Work" });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: "UNAUTHORIZED", message: "Unauthorized" },
    });
  });

  it("rejects an invalid bearer token", async () => {
    const response = await request(app)
      .post("/api/v1/categories")
      .set("Authorization", "Bearer not-a-token")
      .send({ name: "Work" });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("creates a trimmed category with a normalized color", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postCategory(
      { name: "  Deep Work  ", color: "#0f766e" },
      user.id,
    );

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      name: "Deep Work",
      color: "#0F766E",
      taskCount: 0,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(Object.keys(response.body).sort()).toEqual([
      "color",
      "createdAt",
      "id",
      "name",
      "taskCount",
      "updatedAt",
    ]);
    expect(JSON.stringify(response.body)).not.toMatch(/nameKey|name_key|userId|user_id/);

    const stored = await prisma.category.findUnique({
      where: { id: response.body.id },
    });

    expect(stored).toMatchObject({
      userId: user.id,
      name: "Deep Work",
      nameKey: "deep work",
      color: "#0F766E",
    });
  });

  it("defaults color to null", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postCategory({ name: "Work" }, user.id);

    expect(response.status).toBe(201);
    expect(response.body.color).toBeNull();
  });

  it("rejects client-supplied identity and generated fields", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });

    const response = await postCategory(
      {
        id: "11111111-1111-4111-8111-111111111111",
        userId: "22222222-2222-4222-8222-222222222222",
        nameKey: "spoofed",
        name: "Work",
      },
      owner.id,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    await expect(prisma.category.count({ where: { userId: owner.id } })).resolves.toBe(0);
  });

  it("rejects a duplicate canonical name for the same user", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "Work" });

    const response = await postCategory({ name: "  work  " }, user.id);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "CATEGORY_NAME_TAKEN",
        message: "A category with this name already exists.",
      },
    });
    await expect(prisma.category.count()).resolves.toBe(1);
  });

  it("treats Persian and Arabic letter variants as duplicates", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "كاري" });

    const response = await postCategory({ name: "کاری" }, user.id);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CATEGORY_NAME_TAKEN");
  });

  it("allows the same canonical name for different users", async () => {
    const first = await createTestUser({ email: "first@example.com" });
    const second = await createTestUser({ email: "second@example.com" });
    await createTestCategory({ userId: first.id, name: "Work" });

    const response = await postCategory({ name: "Work" }, second.id);

    expect(response.status).toBe(201);
    await expect(prisma.category.count()).resolves.toBe(2);
  });

  it.each([
    ["missing name", {}],
    ["empty name", { name: "" }],
    ["whitespace name", { name: "   " }],
    ["non-string name", { name: 42 }],
    ["too long name", { name: "a".repeat(41) }],
    ["invalid color", { name: "Work", color: "#12345" }],
    ["alpha color", { name: "Work", color: "#11223344" }],
    ["null color on create", { name: "Work", color: null }],
  ])("returns 400 for %s", async (_label, body) => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postCategory(body, user.id);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.issues.length).toBeGreaterThan(0);
    await expect(prisma.category.count()).resolves.toBe(0);
  });

  it("rejects a name that canonicalizes to empty", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await postCategory({ name: "\u0640\u200C\u064B" }, user.id);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("allows 50 categories per user and rejects the 51st", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    for (let index = 0; index < 49; index += 1) {
      await createTestCategory({ userId: user.id, name: `Quota ${index}` });
    }

    const concurrent = await Promise.all([
      postCategory({ name: "Quota 49" }, user.id),
      postCategory({ name: "Quota 50" }, user.id),
    ]);

    expect(concurrent.map((response) => response.status).sort()).toEqual([201, 409]);
    const limited = concurrent.find((response) => response.status === 409);
    expect(limited?.body.error.code).toBe("CATEGORY_LIMIT_REACHED");
    await expect(prisma.category.count({ where: { userId: user.id } })).resolves.toBe(50);
  });

  it("does not leak internals on an unexpected failure", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const spy = vi
      .spyOn(prisma.category, "findFirst")
      .mockRejectedValueOnce(new Error("database exploded"));

    const response = await postCategory({ name: "Work" }, user.id);

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });
    expect(JSON.stringify(response.body)).not.toContain("database exploded");

    spy.mockRestore();
  });
});
