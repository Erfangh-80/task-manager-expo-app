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

function deleteCategory(userId: string, categoryId: string) {
  return request(app)
    .delete(`/api/v1/categories/${categoryId}`)
    .set("Authorization", authHeaderFor(userId));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("DELETE /api/v1/categories/:categoryId", () => {
  it("requires authentication", async () => {
    const response = await request(app).delete(
      "/api/v1/categories/11111111-1111-4111-8111-111111111111",
    );

    expect(response.status).toBe(401);
  });

  it("hard-deletes the owner's category and returns 204", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });

    const response = await deleteCategory(user.id, category.id);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    await expect(
      prisma.category.findUnique({ where: { id: category.id } }),
    ).resolves.toBeNull();
  });

  it("returns 204 when deleting the same category twice", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });

    await deleteCategory(user.id, category.id);
    const response = await deleteCategory(user.id, category.id);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
  });

  it("returns 204 when the category is already absent", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await deleteCategory(
      user.id,
      "11111111-1111-4111-8111-111111111111",
    );

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
  });

  it("returns 400 for a non-UUID id", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await deleteCategory(user.id, "not-a-uuid");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 204 without deleting another user's category", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const category = await createTestCategory({
      userId: owner.id,
      name: "Work",
    });

    const response = await deleteCategory(attacker.id, category.id);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    await expect(
      prisma.category.findUnique({ where: { id: category.id } }),
    ).resolves.not.toBeNull();
  });
});
