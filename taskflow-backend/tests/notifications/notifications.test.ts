import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { closeDatabase, createTestUser, prisma, resetDatabase } from "../helpers/test-db";
import { authHeaderFor } from "../helpers/category-fixtures";
import { createTestTask } from "../helpers/tasks-fixtures";

const app = createApp();

function authenticated(method: "get" | "post" | "patch", path: string, userId?: string) {
  const builder = request(app)[method](path);
  return userId ? builder.set("Authorization", authHeaderFor(userId)) : builder;
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("notification preferences", () => {
  it("requires authentication", async () => {
    const response = await authenticated("get", "/api/v1/notifications/preferences");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("persists per-user defaults and updates without exposing ownership fields", async () => {
    const owner = await createTestUser({ email: "notification-owner@example.com" });
    const other = await createTestUser({ email: "notification-other@example.com" });

    const initial = await authenticated(
      "get",
      "/api/v1/notifications/preferences",
      owner.id,
    );
    expect(initial.status).toBe(200);
    expect(initial.body).toMatchObject({
      taskRemindersEnabled: true,
      reminderTime: "09:00",
    });
    expect(initial.body).not.toHaveProperty("userId");
    await expect(
      prisma.notificationPreference.count({ where: { userId: owner.id } }),
    ).resolves.toBe(1);

    const updated = await authenticated(
      "patch",
      "/api/v1/notifications/preferences",
      owner.id,
    ).send({ taskRemindersEnabled: false, reminderTime: "08:45" });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      taskRemindersEnabled: false,
      reminderTime: "08:45",
    });

    const readBack = await authenticated(
      "get",
      "/api/v1/notifications/preferences",
      owner.id,
    );
    expect(readBack.body).toMatchObject({
      taskRemindersEnabled: false,
      reminderTime: "08:45",
    });

    const otherPreferences = await authenticated(
      "get",
      "/api/v1/notifications/preferences",
      other.id,
    );
    expect(otherPreferences.body).toMatchObject({
      taskRemindersEnabled: true,
      reminderTime: "09:00",
    });
    await expect(
      prisma.notificationPreference.count({ where: { userId: other.id } }),
    ).resolves.toBe(1);
  });

  it.each([
    { body: { userId: "22222222-2222-4222-8222-222222222222" }, label: "owner field" },
    { body: { reminderTime: "25:00" }, label: "out-of-range time" },
    { body: { unknown: true }, label: "unknown field" },
    { body: {}, label: "empty patch" },
  ])("rejects unsafe or invalid preference updates ($label)", async ({ body }) => {
    const owner = await createTestUser({ email: "notification-owner@example.com" });
    const response = await authenticated(
      "patch",
      "/api/v1/notifications/preferences",
      owner.id,
    ).send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    await expect(
      prisma.notificationPreference.count({ where: { userId: owner.id } }),
    ).resolves.toBe(0);
  });
});

describe("notification inbox", () => {
  it("requires authentication", async () => {
    const response = await authenticated("get", "/api/v1/notifications/inbox");
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("records an owned reminder once and persists it in only that user's inbox", async () => {
    const owner = await createTestUser({ email: "notification-owner@example.com" });
    const other = await createTestUser({ email: "notification-other@example.com" });
    const ownTask = await createTestTask({
      userId: owner.id,
      title: "Prepare release",
      dueDate: "2026-12-20",
    });
    const otherTask = await createTestTask({
      userId: other.id,
      title: "Private task",
      dueDate: "2026-12-21",
    });

    const first = await authenticated(
      "post",
      "/api/v1/notifications/inbox/task-reminders",
      owner.id,
    ).send({ taskId: ownTask.id, dueDate: "2026-12-20" });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      type: "TASK_REMINDER",
      taskId: ownTask.id,
      taskTitle: "Prepare release",
      dueDate: "2026-12-20",
      readAt: null,
    });
    expect(first.body).not.toHaveProperty("userId");

    const duplicate = await authenticated(
      "post",
      "/api/v1/notifications/inbox/task-reminders",
      owner.id,
    ).send({ taskId: ownTask.id, dueDate: "2026-12-20" });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.id).toBe(first.body.id);
    await expect(
      prisma.notificationInboxItem.count({ where: { userId: owner.id } }),
    ).resolves.toBe(1);

    const foreign = await authenticated(
      "post",
      "/api/v1/notifications/inbox/task-reminders",
      owner.id,
    ).send({ taskId: otherTask.id, dueDate: "2026-12-21" });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe("NOT_FOUND");

    const list = await authenticated(
      "get",
      "/api/v1/notifications/inbox",
      owner.id,
    );
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ unreadCount: 1 });
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: first.body.id, taskId: ownTask.id });
    expect(list.body.items).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ taskId: otherTask.id })]),
    );
    await expect(
      prisma.notificationInboxItem.count({ where: { userId: other.id } }),
    ).resolves.toBe(0);
  });

  it("does not expose or mark another user's inbox item as read", async () => {
    const owner = await createTestUser({ email: "notification-owner@example.com" });
    const other = await createTestUser({ email: "notification-other@example.com" });
    const task = await createTestTask({
      userId: other.id,
      title: "Private task",
      dueDate: "2026-12-21",
    });
    const item = await authenticated(
      "post",
      "/api/v1/notifications/inbox/task-reminders",
      other.id,
    ).send({ taskId: task.id, dueDate: "2026-12-21" });

    const hidden = await authenticated(
      "get",
      "/api/v1/notifications/inbox",
      owner.id,
    );
    expect(hidden.status).toBe(200);
    expect(hidden.body.items).toEqual([]);
    expect(hidden.body.unreadCount).toBe(0);

    const forbiddenRead = await authenticated(
      "patch",
      `/api/v1/notifications/inbox/${item.body.id}/read`,
      owner.id,
    );
    expect(forbiddenRead.status).toBe(404);

    const ownerRead = await authenticated(
      "patch",
      `/api/v1/notifications/inbox/${item.body.id}/read`,
      other.id,
    );
    expect(ownerRead.status).toBe(200);
    expect(ownerRead.body.readAt).toEqual(expect.any(String));
    await expect(
      prisma.notificationInboxItem.count({ where: { userId: other.id, readAt: null } }),
    ).resolves.toBe(0);
  });

  it("rejects reminders for missing, completed, trashed, or undated tasks", async () => {
    const owner = await createTestUser({ email: "notification-owner@example.com" });
    const noDate = await createTestTask({ userId: owner.id, title: "No date" });
    const completed = await createTestTask({
      userId: owner.id,
      title: "Done",
      status: "DONE",
      dueDate: "2026-12-20",
    });
    const trashed = await createTestTask({
      userId: owner.id,
      title: "Trashed",
      dueDate: "2026-12-20",
      deletedAt: new Date("2026-12-01T00:00:00.000Z"),
    });

    for (const taskId of [noDate.id, completed.id, trashed.id, "22222222-2222-4222-8222-222222222222"]) {
      const response = await authenticated(
        "post",
        "/api/v1/notifications/inbox/task-reminders",
        owner.id,
      ).send({ taskId, dueDate: "2026-12-20" });
      expect(response.status).toBe(404);
    }

    await expect(prisma.notificationInboxItem.count()).resolves.toBe(0);
  });
});
