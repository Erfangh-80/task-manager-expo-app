import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { closeDatabase, prisma, resetDatabase } from "../helpers/test-db";

const app = createApp();

const allowedOrigin = "http://localhost:8081";
const disallowedOrigin = "http://evil.example";

const validRegistration = {
  email: "cors@example.com",
  password: "correct horse battery",
  displayName: "CORS User",
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("CORS", () => {
  it("answers a preflight for the configured Expo web origin", async () => {
    const response = await request(app)
      .options("/api/v1/auth/register")
      .set("Origin", allowedOrigin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
    expect(
      String(response.headers["access-control-allow-headers"]).toLowerCase(),
    ).toContain("content-type");
    expect(response.headers.vary).toContain("Origin");
  });

  it("exposes CORS headers on an actual registration request", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", allowedOrigin)
      .send(validRegistration);

    expect(response.status).toBe(201);
    expect(response.headers["access-control-allow-origin"]).toBe(allowedOrigin);
    expect(response.headers.vary).toContain("Origin");
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it("rejects a disallowed origin during preflight without CORS headers", async () => {
    const response = await request(app)
      .options("/api/v1/auth/register")
      .set("Origin", disallowedOrigin)
      .set("Access-Control-Request-Method", "POST");

    expect(response.status).toBe(403);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers.vary).toContain("Origin");
    expect(response.body).toEqual({
      error: { code: "FORBIDDEN", message: expect.any(String) },
    });
  });

  it("rejects an actual request from a disallowed origin", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", disallowedOrigin)
      .send(validRegistration);

    expect(response.status).toBe(403);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    await expect(prisma.user.count()).resolves.toBe(0);
  });

  it("keeps non-browser requests without an Origin working", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
