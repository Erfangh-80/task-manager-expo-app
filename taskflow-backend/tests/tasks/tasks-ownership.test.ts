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

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("Task ownership isolation", () => {
  it("returns 404 and no data for every cross-user endpoint", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const intruder = await createTestUser({ email: "intruder@example.com" });
    const category = await createTestCategory({
      userId: owner.id,
      name: "Private",
    });
    const task = await createTestTask({
      userId: owner.id,
      title: "Private task",
      categoryIds: [category.id],
    });
    const trashed = await createTestTask({
      userId: owner.id,
      title: "Private trash",
      deletedAt: new Date(),
    });

    const requests = [
      request(app)
        .get(`/api/v1/tasks/${task.id}`)
        .set("Authorization", authHeaderFor(intruder.id)),
      request(app)
        .patch(`/api/v1/tasks/${task.id}`)
        .set("Authorization", authHeaderFor(intruder.id))
        .send({ title: "Stolen" }),
      request(app)
        .delete(`/api/v1/tasks/${task.id}`)
        .set("Authorization", authHeaderFor(intruder.id)),
      request(app)
        .post(`/api/v1/trash/tasks/${trashed.id}/restore`)
        .set("Authorization", authHeaderFor(intruder.id)),
    ];

    const responses = await Promise.all(requests);

    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body.error).toEqual({
        code: "NOT_FOUND",
        message: "Task not found",
      });
      expect(JSON.stringify(response.body)).not.toContain("Private");
    }

    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });
    expect(stored.title).toBe("Private task");
    expect(stored.deletedAt).toBeNull();
  });

  it("does not list another user's tasks or trash", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const intruder = await createTestUser({ email: "intruder@example.com" });
    await createTestTask({
      userId: owner.id,
      title: "Private active",
    });
    await createTestTask({
      userId: owner.id,
      title: "Private trash",
      deletedAt: new Date(),
    });
    const own = await createTestTask({ userId: intruder.id, title: "Mine" });

    const list = await request(app)
      .get("/api/v1/tasks")
      .set("Authorization", authHeaderFor(intruder.id));
    const trash = await request(app)
      .get("/api/v1/trash/tasks")
      .set("Authorization", authHeaderFor(intruder.id));

    expect(list.body.items.map((item: { id: string }) => item.id)).toEqual([
      own.id,
    ]);
    expect(trash.body.items).toEqual([]);
  });

  it("does not allow assigning another user's category on update", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const task = await createTestTask({ userId: owner.id, title: "Mine" });
    const foreign = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });

    const response = await request(app)
      .patch(`/api/v1/tasks/${task.id}`)
      .set("Authorization", authHeaderFor(owner.id))
      .send({ categoryIds: [foreign.id] });

    expect(response.status).toBe(404);
    expect(
      await prisma.taskCategory.count({ where: { taskId: task.id } }),
    ).toBe(0);
  });

  it("does not expose search keys or user ids", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({
      userId: owner.id,
      title: "Visible",
      description: "Searchable body",
    });

    const response = await request(app)
      .get(`/api/v1/tasks/${task.id}`)
      .set("Authorization", authHeaderFor(owner.id));

    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty("userId");
    expect(response.body).not.toHaveProperty("user_id");
    expect(response.body).not.toHaveProperty("searchKey");
    expect(response.body).not.toHaveProperty("search_key");
  });

  it("canonicalizes the search key in the database", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({
      userId: owner.id,
      title: "کار REPORT",
      description: "  گزارش  ",
    });

    const stored = await prisma.task.findUniqueOrThrow({
      where: { id: task.id },
    });

    expect(stored.searchKey).toContain("کار");
    expect(stored.searchKey).toContain("گزارش");
    expect(stored.searchKey).toContain("report");
    expect(stored.searchKey).not.toContain("  ");
  });
});
