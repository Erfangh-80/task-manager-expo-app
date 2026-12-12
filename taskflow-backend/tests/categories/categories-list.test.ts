import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { encodeCursor } from "../../src/modules/categories/cursor";
import {
  authHeaderFor,
  createTestCategory,
} from "../helpers/category-fixtures";
import { createTestTask } from "../helpers/tasks-fixtures";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
} from "../helpers/test-db";

const app = createApp();

function getCategories(userId: string, query = "") {
  return request(app)
    .get(`/api/v1/categories${query}`)
    .set("Authorization", authHeaderFor(userId));
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/categories", () => {
  it("requires authentication", async () => {
    const response = await request(app).get("/api/v1/categories");

    expect(response.status).toBe(401);
  });

  it("returns an empty page when the user has no categories", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await getCategories(user.id);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], nextCursor: null });
  });

  it("returns only the authenticated user's categories", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    await createTestCategory({ userId: owner.id, name: "Mine" });
    await createTestCategory({ userId: other.id, name: "Theirs" });

    const response = await getCategories(owner.id);

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { name: string }) => item.name)).toEqual([
      "Mine",
    ]);
  });

  it("orders by category name ascending regardless of creation time", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const base = new Date("2026-01-01T00:00:00.000Z");
    await createTestCategory({
      userId: user.id,
      name: "Zulu",
      createdAt: new Date(base.getTime()),
    });
    await createTestCategory({
      userId: user.id,
      name: "Alpha",
      createdAt: new Date(base.getTime() + 2000),
    });
    await createTestCategory({
      userId: user.id,
      name: "Middle",
      createdAt: new Date(base.getTime() + 1000),
    });

    const response = await getCategories(user.id);

    expect(response.body.items.map((item: { name: string }) => item.name)).toEqual([
      "Alpha",
      "Middle",
      "Zulu",
    ]);
  });

  it("returns the approved item shape without private fields", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "Work", color: "#0F766E" });

    const response = await getCategories(user.id);
    const [item] = response.body.items;

    expect(Object.keys(item).sort()).toEqual([
      "color",
      "createdAt",
      "id",
      "name",
      "taskCount",
      "updatedAt",
    ]);
    expect(item.color).toBe("#0F766E");
    expect(item.taskCount).toBe(0);
    expect(JSON.stringify(item)).not.toMatch(/nameKey|name_key|userId|user_id/);
  });

  it("includes active and trashed task assignments in taskCount", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });
    await createTestTask({ userId: user.id, categoryIds: [category.id] });
    await createTestTask({
      userId: user.id,
      categoryIds: [category.id],
      deletedAt: new Date("2026-12-01T00:00:00.000Z"),
    });

    const response = await getCategories(user.id);

    expect(response.body.items[0].taskCount).toBe(2);
  });

  it("counts a task only once per category even when it has multiple category assignments", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const work = await createTestCategory({ userId: user.id, name: "Work" });
    const personal = await createTestCategory({ userId: user.id, name: "Personal" });
    await createTestTask({ userId: user.id, categoryIds: [work.id, personal.id] });
    await createTestTask({
      userId: user.id,
      categoryIds: [work.id],
      deletedAt: new Date("2026-12-01T00:00:00.000Z"),
    });

    const response = await getCategories(user.id);
    const counts = new Map(
      response.body.items.map((item: { id: string; taskCount: number }) => [
        item.id,
        item.taskCount,
      ]),
    );

    expect(counts.get(work.id)).toBe(2);
    expect(counts.get(personal.id)).toBe(1);
  });

  it("filters by canonical substring and ignores case", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "Deep Work" });
    await createTestCategory({ userId: user.id, name: "Personal" });
    await createTestCategory({ userId: user.id, name: "WORKOUT" });

    const response = await getCategories(user.id, "?q=WORK");

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { name: string }) => item.name).sort()).toEqual([
      "Deep Work",
      "WORKOUT",
    ]);
  });

  it("canonicalizes Persian search variants", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "كاري" });
    await createTestCategory({ userId: user.id, name: "شخصي" });

    const response = await getCategories(user.id, "?q=کاری");

    expect(response.status).toBe(200);
    expect(response.body.items.map((item: { name: string }) => item.name)).toEqual([
      "كاري",
    ]);
  });

  it("treats % and _ in the query as literal characters", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "100%" });
    await createTestCategory({ userId: user.id, name: "100x" });
    await createTestCategory({ userId: user.id, name: "a_b" });
    await createTestCategory({ userId: user.id, name: "axb" });

    const percent = await getCategories(user.id, "?q=%25");
    const underscore = await getCategories(user.id, "?q=_");

    expect(percent.body.items.map((item: { name: string }) => item.name)).toEqual([
      "100%",
    ]);
    expect(underscore.body.items.map((item: { name: string }) => item.name)).toEqual([
      "a_b",
    ]);
  });

  it("treats an empty or canonical-empty query as no filter", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    await createTestCategory({ userId: user.id, name: "One" });
    await createTestCategory({ userId: user.id, name: "Two" });

    const blank = await getCategories(user.id, "?q=%20%20");
    const zwnj = await getCategories(user.id, "?q=%E2%80%8C");

    expect(blank.body.items).toHaveLength(2);
    expect(zwnj.body.items).toHaveLength(2);
  });

  it("paginates with a stable cursor and no duplicates or omissions", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const base = new Date("2026-02-01T00:00:00.000Z").getTime();

    for (let index = 0; index < 5; index += 1) {
      await createTestCategory({
        userId: user.id,
        name: `Category ${index}`,
        createdAt: new Date(base + index * 1000),
      });
    }

    const first = await getCategories(user.id, "?limit=2");
    expect(first.body.items.map((item: { name: string }) => item.name)).toEqual([
      "Category 0",
      "Category 1",
    ]);
    expect(first.body.nextCursor).toEqual(expect.any(String));

    const second = await getCategories(
      user.id,
      `?limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`,
    );
    expect(second.body.items.map((item: { name: string }) => item.name)).toEqual([
      "Category 2",
      "Category 3",
    ]);
    expect(second.body.nextCursor).toEqual(expect.any(String));

    const third = await getCategories(
      user.id,
      `?limit=2&cursor=${encodeURIComponent(second.body.nextCursor)}`,
    );
    expect(third.body.items.map((item: { name: string }) => item.name)).toEqual([
      "Category 4",
    ]);
    expect(third.body.nextCursor).toBeNull();

    const seen = [
      ...first.body.items,
      ...second.body.items,
      ...third.body.items,
    ].map((item: { id: string }) => item.id);

    expect(new Set(seen).size).toBe(5);
  });

  it("paginates correctly when createdAt values are identical", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const sameInstant = new Date("2026-03-01T00:00:00.000Z");

    for (let index = 0; index < 4; index += 1) {
      await createTestCategory({
        userId: user.id,
        name: `Tie ${index}`,
        createdAt: sameInstant,
      });
    }

    const first = await getCategories(user.id, "?limit=2");
    const second = await getCategories(
      user.id,
      `?limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`,
    );

    const ids = [...first.body.items, ...second.body.items].map(
      (item: { id: string }) => item.id,
    );

    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
    expect(second.body.nextCursor).toBeNull();
  });

  it.each([
    ["limit=0", "?limit=0"],
    ["limit=101", "?limit=101"],
    ["non-numeric limit", "?limit=abc"],
    ["fractional limit", "?limit=1.5"],
    ["empty cursor", "?cursor="],
    ["garbage cursor", "?cursor=not-a-cursor"],
  ])("returns 400 for %s", async (_label, query) => {
    const user = await createTestUser({ email: "owner@example.com" });

    const response = await getCategories(user.id, query);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a cursor that points at another user's category", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const other = await createTestUser({ email: "other@example.com" });
    const foreign = await createTestCategory({
      userId: other.id,
      name: "Foreign",
    });
    const response = await getCategories(
      owner.id,
      `?cursor=${encodeURIComponent(encodeCursor(foreign.id))}`,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a cursor whose row was deleted", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Gone" });
    const cursor = encodeCursor(category.id);
    await prisma.category.delete({ where: { id: category.id } });

    const response = await getCategories(
      user.id,
      `?cursor=${encodeURIComponent(cursor)}`,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("honors the maximum page size", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const base = new Date("2026-04-01T00:00:00.000Z").getTime();

    for (let index = 0; index < 101; index += 1) {
      await createTestCategory({
        userId: user.id,
        name: `Bulk ${index}`,
        createdAt: new Date(base + index),
      });
    }

    const response = await getCategories(user.id, "?limit=100");

    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(100);
    expect(response.body.nextCursor).toEqual(expect.any(String));
  });
});
