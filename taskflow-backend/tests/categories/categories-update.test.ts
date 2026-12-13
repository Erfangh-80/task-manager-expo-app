import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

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

function patchCategory(userId: string, categoryId: string, body: unknown) {
  return request(app)
    .patch(`/api/v1/categories/${categoryId}`)
    .set("Authorization", authHeaderFor(userId))
    .send(body as object);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("PATCH /api/v1/categories/:categoryId", () => {
  it("requires authentication", async () => {
    const response = await request(app)
      .patch("/api/v1/categories/11111111-1111-4111-8111-111111111111")
      .send({ name: "Work" });

    expect(response.status).toBe(401);
  });

  it("updates the name, trims it, and recalculates the canonical key", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
      color: "#0F766E",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const response = await patchCategory(user.id, category.id, {
      name: "  Deep   Work  ",
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: category.id,
      name: "Deep   Work",
      color: "#0F766E",
    });

    const stored = await prisma.category.findUnique({
      where: { id: category.id },
    });

    expect(stored?.nameKey).toBe("deep work");
    expect(stored?.updatedAt.getTime()).toBeGreaterThanOrEqual(
      category.updatedAt.getTime(),
    );
  });

  it("updates and normalizes the color", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });

    const response = await patchCategory(user.id, category.id, {
      color: "#aabbcc",
    });

    expect(response.status).toBe(200);
    expect(response.body.color).toBe("#AABBCC");
    expect(response.body.name).toBe("Work");
  });

  it("clears the color with null", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
      color: "#0F766E",
    });

    const response = await patchCategory(user.id, category.id, { color: null });

    expect(response.status).toBe(200);
    expect(response.body.color).toBeNull();
  });

  it("returns the current category for a no-op patch without rewriting it", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
      color: "#0F766E",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    const response = await patchCategory(user.id, category.id, {
      name: "Work",
      color: "#0F766E",
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: category.id,
      name: "Work",
      color: "#0F766E",
      taskCount: 0,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    });
  });

  it("updates only the visible casing when the canonical key is unchanged", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "work" });

    const response = await patchCategory(user.id, category.id, {
      name: "WORK",
    });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe("WORK");
  });

  it.each([
    ["empty body", {}],
    ["empty name", { name: "   " }],
    ["too long name", { name: "a".repeat(41) }],
    ["invalid color", { name: "Work", color: "red" }],
    ["null name", { name: null }],
    ["unknown-only body", { color2: "#FFFFFF" }],
    ["unknown field beside valid data", { name: "Renamed", color2: true }],
  ])("returns 400 for %s", async (_label, body) => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });

    const response = await patchCategory(user.id, category.id, body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 400 for a non-UUID id", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await patchCategory(user.id, "not-a-uuid", {
      name: "Work",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for a missing category", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await patchCategory(
      user.id,
      "11111111-1111-4111-8111-111111111111",
      { name: "Work" },
    );

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("returns 409 and leaves the row unchanged on a canonical conflict", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "Personal" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
      color: "#0F766E",
    });

    const response = await patchCategory(user.id, category.id, {
      name: " personal ",
      color: "#AABBCC",
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("CATEGORY_NAME_TAKEN");

    const stored = await prisma.category.findUnique({
      where: { id: category.id },
    });

    expect(stored).toMatchObject({ name: "Work", color: "#0F766E" });
  });

  it("allows renaming to a name used by another user", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    await createTestCategory({ userId: other.id, name: "Shared" });
    const category = await createTestCategory({ userId: owner.id, name: "Work" });

    const response = await patchCategory(owner.id, category.id, {
      name: "Shared",
    });

    expect(response.status).toBe(200);
    expect(response.body.name).toBe("Shared");
  });

  it("rejects client-supplied identity and generated fields without mutation", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const category = await createTestCategory({
      userId: owner.id,
      name: "Work",
      color: "#0F766E",
    });

    const response = await patchCategory(owner.id, category.id, {
      name: "Renamed",
      userId: attacker.id,
      nameKey: "spoofed",
      id: "11111111-1111-4111-8111-111111111111",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");

    const stored = await prisma.category.findUnique({
      where: { id: category.id },
    });

    expect(stored).toMatchObject({
      id: category.id,
      userId: owner.id,
      name: "Work",
      nameKey: "work",
      color: "#0F766E",
    });
  });
});
