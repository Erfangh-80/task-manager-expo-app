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
import { createTestTask } from "../helpers/tasks-fixtures";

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

  it("hard-deletes the single active task assigned to the category", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });
    const task = await createTestTask({
      userId: user.id,
      title: "One task",
      categoryIds: [category.id],
    });

    const response = await deleteCategory(user.id, category.id);

    expect(response.status).toBe(204);
    await expect(prisma.task.findUnique({ where: { id: task.id } })).resolves.toBeNull();
    expect(await prisma.taskCategory.count({ where: { taskId: task.id } })).toBe(0);
  });

  it("hard-deletes active and trashed tasks once, including every association of multi-category tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const work = await createTestCategory({ userId: user.id, name: "Work" });
    const personal = await createTestCategory({ userId: user.id, name: "Personal" });
    const other = await createTestCategory({ userId: user.id, name: "Other" });
    const sharedActive = await createTestTask({
      userId: user.id,
      title: "Shared active",
      categoryIds: [work.id, personal.id],
    });
    const sharedTrashed = await createTestTask({
      userId: user.id,
      title: "Shared trashed",
      categoryIds: [work.id, personal.id],
      deletedAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    const workOnly = await createTestTask({
      userId: user.id,
      title: "Work only",
      categoryIds: [work.id],
    });
    const personalOnly = await createTestTask({
      userId: user.id,
      title: "Personal only",
      categoryIds: [personal.id],
    });
    const otherOnly = await createTestTask({
      userId: user.id,
      title: "Other only",
      categoryIds: [other.id],
    });

    const response = await deleteCategory(user.id, work.id);

    expect(response.status).toBe(204);
    for (const task of [sharedActive, sharedTrashed, workOnly]) {
      await expect(prisma.task.findUnique({ where: { id: task.id } })).resolves.toBeNull();
      expect(await prisma.taskCategory.count({ where: { taskId: task.id } })).toBe(0);
    }
    for (const task of [personalOnly, otherOnly]) {
      await expect(prisma.task.findUnique({ where: { id: task.id } })).resolves.not.toBeNull();
    }
    expect(await prisma.taskCategory.count({ where: { taskId: personalOnly.id } })).toBe(1);
    expect(await prisma.taskCategory.count({ where: { taskId: otherOnly.id } })).toBe(1);
    await expect(prisma.category.findUnique({ where: { id: personal.id } })).resolves.not.toBeNull();
  });

  it("rolls back task and association deletion if deleting the category fails", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Protected" });
    const task = await createTestTask({
      userId: user.id,
      categoryIds: [category.id],
    });
    const triggerName = "test_reject_category_hard_delete";
    const functionName = "test_reject_category_hard_delete_fn";

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${functionName}() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'category delete rejected'; END; $$;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${triggerName} BEFORE DELETE ON categories
      FOR EACH ROW EXECUTE FUNCTION ${functionName}();
    `);

    try {
      const response = await deleteCategory(user.id, category.id);

      expect(response.status).toBe(500);
      await expect(prisma.task.findUnique({ where: { id: task.id } })).resolves.not.toBeNull();
      await expect(prisma.category.findUnique({ where: { id: category.id } })).resolves.not.toBeNull();
      expect(await prisma.taskCategory.count({ where: { taskId: task.id } })).toBe(1);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON categories;`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${functionName}();`);
    }
  });

  it("returns 204 without deleting another user's category or tasks", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const category = await createTestCategory({
      userId: owner.id,
      name: "Work",
    });
    const ownedTask = await createTestTask({
      userId: owner.id,
      categoryIds: [category.id],
    });
    const attackerTask = await createTestTask({ userId: attacker.id });

    const response = await deleteCategory(attacker.id, category.id);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    await expect(
      prisma.category.findUnique({ where: { id: category.id } }),
    ).resolves.not.toBeNull();
    await expect(prisma.task.findUnique({ where: { id: ownedTask.id } })).resolves.not.toBeNull();
    await expect(prisma.task.findUnique({ where: { id: attackerTask.id } })).resolves.not.toBeNull();
  });
});
