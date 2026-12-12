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
  resetDatabase,
} from "../helpers/test-db";

const app = createApp();

function getCategory(userId: string, categoryId: string) {
  return request(app)
    .get(`/api/v1/categories/${categoryId}`)
    .set("Authorization", authHeaderFor(userId));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/categories/:categoryId", () => {
  it("requires authentication", async () => {
    const response = await request(app).get(
      "/api/v1/categories/11111111-1111-4111-8111-111111111111",
    );

    expect(response.status).toBe(401);
  });

  it("returns the category for its owner", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
      color: "#0F766E",
    });

    const response = await getCategory(user.id, category.id);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: category.id,
      name: "Work",
      color: "#0F766E",
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    });
  });

  it("returns 400 for a non-UUID id", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await getCategory(user.id, "not-a-uuid");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("returns 404 for a missing category", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await getCategory(
      user.id,
      "11111111-1111-4111-8111-111111111111",
    );

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Category not found" },
    });
  });
});
