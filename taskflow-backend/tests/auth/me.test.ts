import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { authHeaderFor } from "../helpers/category-fixtures";
import {
  closeDatabase,
  createTestUser,
  resetDatabase,
} from "../helpers/test-db";

const app = createApp();

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/auth/me", () => {
  it("requires a valid access token", async () => {
    const missing = await request(app).get("/api/v1/auth/me");
    const invalid = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer not-a-jwt");

    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("UNAUTHORIZED");
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns the current authenticated user using the login user contract", async () => {
    const user = await createTestUser({
      email: "profile@example.com",
      displayName: "Noor Example",
      timezone: "Europe/Amsterdam",
    });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", authHeaderFor(user.id));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: user.id,
        email: "profile@example.com",
        displayName: "Noor Example",
        timezone: "Europe/Amsterdam",
        isActive: true,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|tokenHash/i);
  });

  it("does not return an identity for an unknown user", async () => {
    const unknownUserId = "11111111-1111-4111-8111-111111111111";

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", authHeaderFor(unknownUserId));

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});
