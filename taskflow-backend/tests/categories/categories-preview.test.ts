import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { authHeaderFor, createTestCategory } from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  resetDatabase,
} from "../helpers/test-db";
import { createTestTask } from "../helpers/tasks-fixtures";

const app = createApp();

function listCategoryTasks(
  userId: string,
  categoryId: string,
  query: Record<string, string> = {},
) {
  return request(app)
    .get(`/api/v1/categories/${categoryId}/tasks`)
    .query(query)
    .set("Authorization", authHeaderFor(userId));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/categories/:categoryId/tasks", () => {
  it("requires authentication", async () => {
    const response = await request(app).get(
      "/api/v1/categories/11111111-1111-4111-8111-111111111111/tasks",
    );

    expect(response.status).toBe(401);
  });

  it("returns active and trashed owned tasks once with full associations and pagination", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const otherUser = await createTestUser({ email: "other@example.com" });
    const work = await createTestCategory({ userId: user.id, name: "Work" });
    const personal = await createTestCategory({ userId: user.id, name: "Personal" });
    const active = await createTestTask({
      userId: user.id,
      title: "Active review",
      categoryIds: [work.id, personal.id],
      createdAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    const trashed = await createTestTask({
      userId: user.id,
      title: "Trashed review",
      categoryIds: [work.id],
      createdAt: new Date("2026-12-02T10:00:00.000Z"),
      deletedAt: new Date("2026-12-03T10:00:00.000Z"),
    });
    await createTestTask({
      userId: otherUser.id,
      title: "Foreign task",
    });

    const response = await listCategoryTasks(user.id, work.id, {
      page: "1",
      pageSize: "1",
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 1, pageSize: 1, total: 2 });
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      id: trashed.id,
      title: "Trashed review",
      deletedAt: expect.any(String),
      categoryIds: [work.id],
    });

    const secondPage = await listCategoryTasks(user.id, work.id, {
      page: "2",
      pageSize: "1",
    });
    expect(secondPage.body.items[0]).toMatchObject({
      id: active.id,
      title: "Active review",
      deletedAt: null,
      categoryIds: [personal.id, work.id],
    });
  });

  it("does not expose tasks for a foreign or absent category", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreignCategory = await createTestCategory({
      userId: other.id,
      name: "Private",
    });

    const response = await listCategoryTasks(owner.id, foreignCategory.id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
  });

  it("returns an empty list for an owned category without tasks", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: owner.id, name: "Empty" });

    const response = await listCategoryTasks(owner.id, category.id);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ items: [], page: 1, pageSize: 25, total: 0 });
  });

  it("rejects invalid pagination", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: owner.id, name: "Work" });

    const response = await listCategoryTasks(owner.id, category.id, { pageSize: "1001" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
