import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { closeDatabase, prisma, resetDatabase } from "../helpers/test-db";

const app = createApp();

const validRegistration = {
  email: "User@Example.com",
  password: "correct horse battery",
  displayName: "  Test User  ",
};

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/auth/register", () => {
  it("creates an active user without a session or tokens", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send(validRegistration);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: {
        id: expect.any(String),
        email: "user@example.com",
        displayName: "Test User",
        timezone: "Asia/Tehran",
        isActive: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    });
    expect(JSON.stringify(response.body)).not.toMatch(/password|token|locale/i);

    const user = await prisma.user.findFirst({
      where: { email: "user@example.com" },
    });

    expect(user?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(user?.passwordHash).not.toContain(validRegistration.password);
    await expect(prisma.userSession.count()).resolves.toBe(0);
    await expect(prisma.refreshToken.count()).resolves.toBe(0);
  });

  it("treats email uniqueness case-insensitively", async () => {
    await request(app).post("/api/v1/auth/register").send(validRegistration).expect(201);

    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...validRegistration, email: "USER@example.com" });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: expect.any(String) },
    });
    await expect(prisma.user.count()).resolves.toBe(1);
  });

  it("stores an explicit IANA timezone", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...validRegistration, timezone: "Europe/Berlin" })
      .expect(201);

    expect(response.body.user.timezone).toBe("Europe/Berlin");
  });

  it.each([
    ["invalid timezone", { timezone: "Mars/Olympus" }],
    ["short password", { password: "short" }],
    ["empty display name", { displayName: "   " }],
    ["invalid email", { email: "not-an-email" }],
  ])("rejects %s with VALIDATION_ERROR", async (_label, override) => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...validRegistration, ...override });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.details.issues).toEqual(expect.any(Array));
  });

  it("does not echo the password in a validation error", async () => {
    const response = await request(app)
      .post("/api/v1/auth/register")
      .send({ ...validRegistration, password: "short" });

    expect(JSON.stringify(response.body)).not.toContain("short");
  });
});
