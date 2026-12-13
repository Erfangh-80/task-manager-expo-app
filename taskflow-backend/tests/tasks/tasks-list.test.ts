import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { todayInTimeZone } from "../../src/modules/tasks/task-dates";
import { createTestCategory } from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  resetDatabase,
} from "../helpers/test-db";
import { authHeaderFor, createTestTask } from "../helpers/tasks-fixtures";

const app = createApp();

function getTasks(
  userId: string,
  query: Record<string, string> = {},
) {
  return request(app)
    .get("/api/v1/tasks")
    .query(query)
    .set("Authorization", authHeaderFor(userId));
}

function offsetDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/tasks", () => {
  it("requires authentication", async () => {
    const response = await request(app).get("/api/v1/tasks");

    expect(response.status).toBe(401);
  });

  it("returns only active owned tasks", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const active = await createTestTask({ userId: user.id, title: "Active" });
    await createTestTask({
      userId: user.id,
      title: "Trashed",
      deletedAt: new Date(),
    });
    await createTestTask({ userId: other.id, title: "Foreign" });

    const response = await getTasks(user.id);

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      active.id,
    ]);
    expect(response.body.total).toBe(1);
  });

  it("uses the approved default priority, due-date, and creation ordering", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const base = new Date("2026-12-01T10:00:00.000Z");

    const low = await createTestTask({
      userId: user.id,
      title: "Low",
      priority: "LOW",
      createdAt: new Date(base.getTime() + 5000),
    });
    const mediumNullDue = await createTestTask({
      userId: user.id,
      title: "Medium null due",
      priority: "MEDIUM",
      createdAt: new Date(base.getTime() + 4000),
    });
    const highLate = await createTestTask({
      userId: user.id,
      title: "High late",
      priority: "HIGH",
      dueDate: "2026-12-20",
      createdAt: new Date(base.getTime() + 3000),
    });
    const highEarly = await createTestTask({
      userId: user.id,
      title: "High early",
      priority: "HIGH",
      dueDate: "2026-12-05",
      createdAt: new Date(base.getTime() + 2000),
    });
    const urgent = await createTestTask({
      userId: user.id,
      title: "Urgent",
      priority: "URGENT",
      dueDate: "2026-12-30",
      createdAt: new Date(base.getTime() + 1000),
    });

    const response = await getTasks(user.id);

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      urgent.id,
      highEarly.id,
      highLate.id,
      mediumNullDue.id,
      low.id,
    ]);
  });

  it("paginates with total and deterministic pages", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const tasks = [];

    for (let index = 0; index < 5; index += 1) {
      tasks.push(
        await createTestTask({
          userId: user.id,
          title: `Task ${index}`,
          createdAt: new Date(`2026-12-0${index + 1}T10:00:00.000Z`),
        }),
      );
    }

    const first = await getTasks(user.id, { page: "1", pageSize: "2" });
    const second = await getTasks(user.id, { page: "2", pageSize: "2" });
    const third = await getTasks(user.id, { page: "3", pageSize: "2" });

    expect(first.body).toMatchObject({ page: 1, pageSize: 2, total: 5 });
    expect(first.body.items).toHaveLength(2);
    expect(second.body.items).toHaveLength(2);
    expect(third.body.items).toHaveLength(1);

    const ids = [
      ...first.body.items,
      ...second.body.items,
      ...third.body.items,
    ].map((item: { id: string }) => item.id);

    expect(new Set(ids).size).toBe(5);
  });

  it("returns an empty page past the end", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestTask({ userId: user.id, title: "Only" });

    const response = await getTasks(user.id, { page: "5", pageSize: "20" });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 5, pageSize: 20, total: 1 });
    expect(response.body.items).toEqual([]);
  });

  it("intersects compatible search, status, priority, category, and date filters", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const ownedCategory = await createTestCategory({
      userId: user.id,
      name: "Work",
    });
    const otherCategory = await createTestCategory({
      userId: user.id,
      name: "Personal",
    });

    const matching = await createTestTask({
      userId: user.id,
      title: "Release report",
      status: "TODO",
      priority: "HIGH",
      dueDate: "2026-12-15",
      categoryIds: [ownedCategory.id],
    });
    await createTestTask({
      userId: user.id,
      title: "Release completed",
      status: "DONE",
      priority: "HIGH",
      dueDate: "2026-12-15",
      categoryIds: [ownedCategory.id],
    });
    await createTestTask({
      userId: user.id,
      title: "Release low priority",
      status: "TODO",
      priority: "LOW",
      dueDate: "2026-12-15",
      categoryIds: [ownedCategory.id],
    });
    await createTestTask({
      userId: user.id,
      title: "Release other category",
      status: "TODO",
      priority: "HIGH",
      dueDate: "2026-12-15",
      categoryIds: [otherCategory.id],
    });
    await createTestTask({
      userId: user.id,
      title: "Release outside range",
      status: "TODO",
      priority: "HIGH",
      dueDate: "2026-12-21",
      categoryIds: [ownedCategory.id],
    });
    await createTestTask({
      userId: user.id,
      title: "Deploy report",
      status: "TODO",
      priority: "HIGH",
      dueDate: "2026-12-15",
      categoryIds: [ownedCategory.id],
    });

    const response = await getTasks(user.id, {
      q: "release",
      status: "TODO",
      priority: "HIGH",
      categoryId: ownedCategory.id,
      dueFrom: "2026-12-10",
      dueTo: "2026-12-20",
    });

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      matching.id,
    ]);
  });

  it("filters by status, priority, and category", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({
      userId: user.id,
      name: "Work",
    });
    const done = await createTestTask({
      userId: user.id,
      title: "Done",
      status: "DONE",
      categoryIds: [category.id],
    });
    const urgent = await createTestTask({
      userId: user.id,
      title: "Urgent",
      priority: "URGENT",
      categoryIds: [category.id],
    });
    await createTestTask({ userId: user.id, title: "Other" });

    expect(
      (await getTasks(user.id, { status: "DONE" })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([done.id]);

    expect(
      (await getTasks(user.id, { priority: "URGENT" })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([urgent.id]);

    expect(
      (await getTasks(user.id, { categoryId: category.id })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([urgent.id, done.id]);
  });

  it("returns an empty list for another user's category filter", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreign = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });
    await createTestTask({ userId: user.id, title: "Mine" });

    const response = await getTasks(user.id, { categoryId: foreign.id });

    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
  });

  it("filters by exact date and inclusive range", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const first = await createTestTask({
      userId: user.id,
      title: "First",
      dueDate: "2026-12-10",
    });
    const second = await createTestTask({
      userId: user.id,
      title: "Second",
      dueDate: "2026-12-11",
    });
    await createTestTask({
      userId: user.id,
      title: "Outside",
      dueDate: "2026-12-20",
    });

    expect(
      (await getTasks(user.id, { dueDate: "2026-12-10" })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([first.id]);

    expect(
      (
        await getTasks(user.id, {
          dueFrom: "2026-12-10",
          dueTo: "2026-12-11",
        })
      ).body.items.map((item: { id: string }) => item.id),
    ).toEqual([first.id, second.id]);

    const exactWithLowerBound = await getTasks(user.id, {
      dueDate: "2026-12-11",
      dueFrom: "2026-12-10",
    });
    const exactWithUpperBound = await getTasks(user.id, {
      dueDate: "2026-12-11",
      dueTo: "2026-12-11",
    });

    expect(exactWithLowerBound.status).toBe(400);
    expect(exactWithLowerBound.body.error.code).toBe("VALIDATION_ERROR");
    expect(exactWithUpperBound.status).toBe(400);
    expect(exactWithUpperBound.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("uses the user timezone for today and overdue and excludes DONE", async () => {
    const user = await createTestUser({
      email: "owner@example.com",
      timezone: "America/New_York",
    });
    const today = todayInTimeZone("America/New_York");
    const yesterday = offsetDate(today, -1);

    const overdue = await createTestTask({
      userId: user.id,
      title: "Overdue",
      dueDate: yesterday,
    });
    const dueToday = await createTestTask({
      userId: user.id,
      title: "Today",
      dueDate: today,
    });
    await createTestTask({
      userId: user.id,
      title: "Done today",
      status: "DONE",
      dueDate: today,
    });
    await createTestTask({
      userId: user.id,
      title: "Done overdue",
      status: "DONE",
      dueDate: yesterday,
    });
    await createTestTask({
      userId: user.id,
      title: "Future",
      dueDate: offsetDate(today, 1),
    });

    expect(
      (await getTasks(user.id, { overdue: "true" })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([overdue.id]);

    expect(
      (await getTasks(user.id, { today: "true" })).body.items.map(
        (item: { id: string }) => item.id,
      ),
    ).toEqual([dueToday.id]);

    const contradictory = await getTasks(user.id, {
      today: "true",
      overdue: "true",
    });
    expect(contradictory.status).toBe(400);
    expect(contradictory.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("search matches canonical Persian variants across title and description", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const titleMatch = await createTestTask({
      userId: user.id,
      title: "گزارش کار",
    });
    const descriptionMatch = await createTestTask({
      userId: user.id,
      title: "Other",
      description: "كار روزانه",
    });
    await createTestTask({ userId: user.id, title: "Unrelated" });

    const response = await getTasks(user.id, { q: "كار" });

    expect(response.body.total).toBe(2);
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([titleMatch.id, descriptionMatch.id]),
    );
  });

  it("treats SQL LIKE metacharacters and the escape character literally", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const percent = await createTestTask({
      userId: user.id,
      title: "100% done",
    });
    await createTestTask({ userId: user.id, title: "100 done" });
    const underscore = await createTestTask({
      userId: user.id,
      title: "a_b",
    });
    await createTestTask({ userId: user.id, title: "axb" });
    const backslash = await createTestTask({
      userId: user.id,
      title: "path\\to\\file",
    });
    await createTestTask({ userId: user.id, title: "path/to/file" });

    const percentResponse = await getTasks(user.id, { q: "%" });
    const underscoreResponse = await getTasks(user.id, { q: "_" });
    const backslashResponse = await getTasks(user.id, { q: "\\" });

    expect(percentResponse.body.items.map((item: { id: string }) => item.id)).toEqual([
      percent.id,
    ]);
    expect(
      underscoreResponse.body.items.map((item: { id: string }) => item.id),
    ).toEqual([underscore.id]);
    expect(
      backslashResponse.body.items.map((item: { id: string }) => item.id),
    ).toEqual([backslash.id]);
  });

  it("omits whitespace-only search and rejects non-empty canonical-empty search", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const task = await createTestTask({ userId: user.id, title: "Task" });

    const whitespace = await getTasks(user.id, { q: "   " });
    expect(whitespace.status).toBe(200);
    expect(whitespace.body.items.map((item: { id: string }) => item.id)).toEqual([
      task.id,
    ]);

    const canonicalEmpty = await getTasks(user.id, { q: "\u064B" });
    expect(canonicalEmpty.status).toBe(400);
    expect(canonicalEmpty.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("supports ascending and descending directions for each existing sort field", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const base = new Date("2026-12-01T00:00:00.000Z");
    const alpha = await createTestTask({
      userId: user.id,
      title: "Alpha",
      priority: "LOW",
      dueDate: "2026-12-11",
      createdAt: new Date(base.getTime()),
      updatedAt: new Date(base.getTime() + 2_000),
    });
    const beta = await createTestTask({
      userId: user.id,
      title: "Beta",
      priority: "HIGH",
      dueDate: "2026-12-10",
      createdAt: new Date(base.getTime() + 1_000),
      updatedAt: new Date(base.getTime() + 1_000),
    });

    const idsFor = async (sort: string) =>
      (await getTasks(user.id, { sort })).body.items.map(
        (item: { id: string }) => item.id,
      );

    expect(await idsFor("createdAt")).toEqual([alpha.id, beta.id]);
    expect(await idsFor("-createdAt")).toEqual([beta.id, alpha.id]);
    expect(await idsFor("dueDate")).toEqual([beta.id, alpha.id]);
    expect(await idsFor("-dueDate")).toEqual([alpha.id, beta.id]);
    expect(await idsFor("title")).toEqual([alpha.id, beta.id]);
    expect(await idsFor("-title")).toEqual([beta.id, alpha.id]);
    expect(await idsFor("updatedAt")).toEqual([beta.id, alpha.id]);
    expect(await idsFor("-updatedAt")).toEqual([alpha.id, beta.id]);
  });

  it.each([
    [{ status: "BLOCKED" }, "bad status"],
    [{ priority: "CRITICAL" }, "bad priority"],
    [{ categoryId: "nope" }, "bad category"],
    [{ sort: "nope" }, "bad sort"],
    [{ page: "0" }, "bad page"],
    [{ pageSize: "101" }, "bad page size"],
    [{ dueDate: "2026-02-30" }, "bad date"],
    [{ dueFrom: "2026-12-10", dueTo: "2026-12-01" }, "reversed range"],
    [{ unexpected: "true" }, "unknown query field"],
  ])("rejects invalid list query (%s)", async (query, _label) => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await getTasks(user.id, query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
