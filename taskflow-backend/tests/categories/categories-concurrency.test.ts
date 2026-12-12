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

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("category concurrency", () => {
  it("creates exactly one row when two identical creates race", async () => {
    const user = await createTestUser({ email: "owner@example.com" });

    const responses = await Promise.all([
      request(app)
        .post("/api/v1/categories")
        .set("Authorization", authHeaderFor(user.id))
        .send({ name: "Work" }),
      request(app)
        .post("/api/v1/categories")
        .set("Authorization", authHeaderFor(user.id))
        .send({ name: "work" }),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 409]);
    await expect(prisma.category.count()).resolves.toBe(1);
  });

  it("allows the same canonical name across users when creates race", async () => {
    const first = await createTestUser({ email: "first@example.com" });
    const second = await createTestUser({ email: "second@example.com" });

    const responses = await Promise.all([
      request(app)
        .post("/api/v1/categories")
        .set("Authorization", authHeaderFor(first.id))
        .send({ name: "Work" }),
      request(app)
        .post("/api/v1/categories")
        .set("Authorization", authHeaderFor(second.id))
        .send({ name: "Work" }),
    ]);

    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    await expect(prisma.category.count()).resolves.toBe(2);
  });

  it("lets only one of two racing renames win the canonical key", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const first = await createTestCategory({ userId: user.id, name: "First" });
    const second = await createTestCategory({ userId: user.id, name: "Second" });

    const responses = await Promise.all([
      request(app)
        .patch(`/api/v1/categories/${first.id}`)
        .set("Authorization", authHeaderFor(user.id))
        .send({ name: "Shared" }),
      request(app)
        .patch(`/api/v1/categories/${second.id}`)
        .set("Authorization", authHeaderFor(user.id))
        .send({ name: "shared" }),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409]);

    const rows = await prisma.category.findMany({
      where: { userId: user.id },
      orderBy: { id: "asc" },
    });
    const shared = rows.filter((row) => row.nameKey === "shared");

    expect(shared).toHaveLength(1);
  });

  it("returns 204 for both requests when two deletes race", async () => {
    const user = await createTestUser({ email: "owner@example.com" });
    const category = await createTestCategory({ userId: user.id, name: "Work" });

    const responses = await Promise.all([
      request(app)
        .delete(`/api/v1/categories/${category.id}`)
        .set("Authorization", authHeaderFor(user.id)),
      request(app)
        .delete(`/api/v1/categories/${category.id}`)
        .set("Authorization", authHeaderFor(user.id)),
    ]);

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([204, 204]);
    await expect(prisma.category.count()).resolves.toBe(0);
  });
});
