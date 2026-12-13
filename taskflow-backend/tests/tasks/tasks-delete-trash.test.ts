import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { createTestCategory } from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
} from "../helpers/test-db";
import { authHeaderFor, createTestTask } from "../helpers/tasks-fixtures";

const app = createApp();

function deleteTask(userId: string, taskId: string) {
  return request(app)
    .delete(`/api/v1/tasks/${taskId}`)
    .set("Authorization", authHeaderFor(userId));
}

function listTrash(userId: string, query: Record<string, string> = {}) {
  return request(app)
    .get("/api/v1/trash/tasks")
    .query(query)
    .set("Authorization", authHeaderFor(userId));
}

function restore(userId: string, taskId: string) {
  return request(app)
    .post(`/api/v1/trash/tasks/${taskId}/restore`)
    .set("Authorization", authHeaderFor(userId));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("DELETE /api/v1/tasks/:taskId", () => {
  it("soft-deletes an active owned task and preserves assignments", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });
    const task = await createTestTask({
      userId: user.id,
      title: "Trash me",
      categoryIds: [category.id],
    });

    const response = await deleteTask(user.id, task.id);

    expect(response.status).toBe(204);
    expect(response.body).toEqual({});

    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(stored.deletedAt).not.toBeNull();
    expect(
      await prisma.taskCategory.count({ where: { taskId: task.id } }),
    ).toBe(1);

    expect(
      (
        await request(app)
          .get(`/api/v1/tasks/${task.id}`)
          .set("Authorization", authHeaderFor(user.id))
      ).status,
    ).toBe(404);
    expect((await listTrash(user.id)).body.items[0].id).toBe(task.id);
  });

  it("soft-deletes a task with multiple category links without removing any assignment", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const work = await createTestCategory({ userId: user.id, name: "Work" });
    const personal = await createTestCategory({ userId: user.id, name: "Personal" });
    const task = await createTestTask({
      userId: user.id,
      title: "Keep my labels in Trash",
      categoryIds: [work.id, personal.id],
    });

    const response = await deleteTask(user.id, task.id);

    expect(response.status).toBe(204);
    expect((await listTrash(user.id)).body.items[0].categoryIds).toEqual(
      expect.arrayContaining([work.id, personal.id]),
    );
    expect(await prisma.taskCategory.count({ where: { taskId: task.id } })).toBe(2);
  });

  it("returns 204 for a second delete", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({ userId: user.id });

    expect((await deleteTask(user.id, task.id)).status).toBe(204);
    expect((await deleteTask(user.id, task.id)).status).toBe(204);
  });

  it("returns 404 for a foreign or missing task", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreign = await createTestTask({ userId: other.id });

    expect((await deleteTask(user.id, foreign.id)).status).toBe(404);
    expect(
      (await deleteTask(user.id, "11111111-1111-4111-8111-111111111111"))
        .status,
    ).toBe(404);
  });
});

describe("GET /api/v1/trash/tasks", () => {
  it("lists only trashed owned tasks in deletedAt DESC order with pagination", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const older = await createTestTask({
      userId: user.id,
      title: "Older",
      deletedAt: new Date("2026-12-01T10:00:00.000Z"),
    });
    const newer = await createTestTask({
      userId: user.id,
      title: "Newer",
      deletedAt: new Date("2026-12-02T10:00:00.000Z"),
    });
    await createTestTask({ userId: user.id, title: "Active" });
    await createTestTask({
      userId: other.id,
      title: "Foreign",
      deletedAt: new Date("2026-12-03T10:00:00.000Z"),
    });

    const all = await listTrash(user.id);
    const page = await listTrash(user.id, { page: "2", pageSize: "1" });

    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect(all.body.items.map((item: { id: string }) => item.id)).toEqual([
      newer.id,
      older.id,
    ]);
    expect(page.body).toMatchObject({ page: 2, pageSize: 1, total: 2 });
    expect(page.body.items[0].id).toBe(older.id);
  });

  it("rejects unknown filters on the Trash endpoint", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await listTrash(user.id, {
      q: "ignored",
      status: "DONE",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires authentication", async () => {
    expect((await request(app).get("/api/v1/trash/tasks")).status).toBe(401);
  });
});

describe("POST /api/v1/trash/tasks/:taskId/restore", () => {
  it("restores a trashed task and preserves assignments", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });
    const task = await createTestTask({
      userId: user.id,
      title: "Restore me",
      categoryIds: [category.id],
      deletedAt: new Date("2026-12-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    });

    const response = await restore(user.id, task.id);

    expect(response.status).toBe(200);
    expect(response.body.deletedAt).toBeNull();
    expect(response.body.categoryIds).toEqual([category.id]);
    expect(response.body.updatedAt).not.toBe("2026-12-01T10:00:00.000Z");

    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(stored.deletedAt).toBeNull();
    expect(
      await prisma.taskCategory.count({ where: { taskId: task.id } }),
    ).toBe(1);
    expect((await listTrash(user.id)).body.total).toBe(0);

    const repeated = await restore(user.id, task.id);
    expect(repeated.status).toBe(200);
    expect(repeated.body.updatedAt).toBe(response.body.updatedAt);
    expect(repeated.body.categoryIds).toEqual([category.id]);
  });

  it("returns the current task for an active restore and 404 for foreign or missing tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const active = await createTestTask({ userId: user.id });
    const foreign = await createTestTask({
      userId: other.id,
      deletedAt: new Date(),
    });

    const repeated = await restore(user.id, active.id);
    expect(repeated.status).toBe(200);
    expect(repeated.body.id).toBe(active.id);
    expect((await restore(user.id, foreign.id)).status).toBe(404);
    expect(
      (await restore(user.id, "11111111-1111-4111-8111-111111111111")).status,
    ).toBe(404);
  });

  it("cannot restore a task permanently deleted with its category", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Temporary",
    });
    const task = await createTestTask({
      userId: user.id,
      categoryIds: [category.id],
      deletedAt: new Date(),
    });

    const deletedCategory = await request(app)
      .delete(`/api/v1/categories/${category.id}`)
      .set("Authorization", authHeaderFor(user.id));
    expect(deletedCategory.status).toBe(204);
    await expect(
      prisma.task.findUnique({ where: { id: task.id } }),
    ).resolves.toBeNull();

    const response = await restore(user.id, task.id);

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(await prisma.task.count({ where: { id: task.id } })).toBe(0);
  });
});
