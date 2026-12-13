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
const missingId = "11111111-1111-4111-8111-111111111111";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("category ownership isolation", () => {
  it("returns an identical 404 for a foreign category and a missing category", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const foreign = await createTestCategory({
      userId: owner.id,
      name: "Secret",
      color: "#123456",
    });

    const foreignResponse = await request(app)
      .get(`/api/v1/categories/${foreign.id}`)
      .set("Authorization", authHeaderFor(attacker.id));
    const missingResponse = await request(app)
      .get(`/api/v1/categories/${missingId}`)
      .set("Authorization", authHeaderFor(attacker.id));

    expect(foreignResponse.status).toBe(404);
    expect(missingResponse.status).toBe(404);
    expect(foreignResponse.body).toEqual(missingResponse.body);
    expect(JSON.stringify(foreignResponse.body)).not.toContain("Secret");
    expect(JSON.stringify(foreignResponse.body)).not.toContain(owner.id);
  });

  it("does not update a foreign category", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const foreign = await createTestCategory({
      userId: owner.id,
      name: "Secret",
      color: "#123456",
    });

    const response = await request(app)
      .patch(`/api/v1/categories/${foreign.id}`)
      .set("Authorization", authHeaderFor(attacker.id))
      .send({ name: "Hijacked", color: null });

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");

    const stored = await prisma.category.findUnique({
      where: { id: foreign.id },
    });

    expect(stored).toMatchObject({ name: "Secret", color: "#123456" });
  });

  it("uses 404 for foreign reads and updates, and a no-op 204 for foreign deletes", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    const foreign = await createTestCategory({ userId: owner.id, name: "Secret" });

    const responses = await Promise.all([
      request(app)
        .get(`/api/v1/categories/${foreign.id}`)
        .set("Authorization", authHeaderFor(attacker.id)),
      request(app)
        .patch(`/api/v1/categories/${foreign.id}`)
        .set("Authorization", authHeaderFor(attacker.id))
        .send({ name: "Hijacked" }),
      request(app)
        .delete(`/api/v1/categories/${foreign.id}`)
        .set("Authorization", authHeaderFor(attacker.id)),
    ]);

    expect(responses[0]?.status).toBe(404);
    expect(responses[1]?.status).toBe(404);
    expect(responses[2]?.status).toBe(204);
    expect(responses[2]?.text).toBe("");
    for (const response of responses) {
      expect(response.status).not.toBe(403);
    }
  });

  it("does not allow a cursor from another user's list to cross the boundary", async () => {
    const owner = await createTestUser({ email: "owner@example.com" });
    const attacker = await createTestUser({ email: "attacker@example.com" });
    await createTestCategory({ userId: owner.id, name: "Secret one" });
    await createTestCategory({ userId: owner.id, name: "Secret two" });
    await createTestCategory({ userId: attacker.id, name: "Visible" });

    const list = await request(app)
      .get("/api/v1/categories?limit=1")
      .set("Authorization", authHeaderFor(owner.id));

    expect(list.body.nextCursor).toEqual(expect.any(String));

    const response = await request(app)
      .get(
        `/api/v1/categories?cursor=${encodeURIComponent(list.body.nextCursor)}`,
      )
      .set("Authorization", authHeaderFor(attacker.id));

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
