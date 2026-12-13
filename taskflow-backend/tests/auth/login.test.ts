import argon2 from "argon2";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { resetAuthRateLimitBucketsForTests } from "../../src/middleware/auth-rate-limit";
import {
  PRODUCTION_ARGON2_OPTIONS,
  createPasswordService,
} from "../../src/modules/auth/password";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
  setUserActive,
} from "../helpers/test-db";

const app = createApp();

const password = "correct horse battery";
const email = "user@example.com";

function login(inputEmail = email, inputPassword = password) {
  return request(app)
    .post("/api/v1/auth/login")
    .send({ email: inputEmail, password: inputPassword });
}

beforeEach(async () => {
  // Isolate process-local auth buckets; resetDatabase only clears SQL rows.
  resetAuthRateLimitBucketsForTests();
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/auth/login", () => {
  it("returns the approved response shape and persists an active session", async () => {
    const user = await createTestUser({ email });

    const response = await login();

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      "accessToken",
      "refreshToken",
      "session",
      "user",
    ]);
    expect(response.body.user).toMatchObject({
      id: user.id,
      email,
      displayName: "Test User",
      timezone: "Asia/Tehran",
      isActive: true,
    });
    expect(response.body.session.id).toEqual(expect.any(String));
    expect(response.body.session.device).toEqual({
      deviceId: null,
      label: null,
      platform: null,
      appVersion: null,
    });

    const sessionTtl =
      new Date(response.body.session.expiresAt).getTime() - Date.now();
    expect(sessionTtl).toBeGreaterThan(29 * 24 * 60 * 60 * 1000);
    expect(sessionTtl).toBeLessThanOrEqual(30 * 24 * 60 * 60 * 1000 + 2_000);

    const sessions = await prisma.userSession.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.id).toBe(response.body.session.id);
    expect(sessions[0]?.userId).toBe(user.id);

    const tokens = await prisma.refreshToken.findMany();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.tokenHash).not.toBe(response.body.refreshToken);
    expect(tokens[0]?.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokens[0]?.sessionId).toBe(sessions[0]?.id);
    expect(tokens[0]?.expiresAt.getTime()).toBe(sessions[0]?.expiresAt.getTime());

    expect(JSON.stringify(response.body)).not.toMatch(
      /passwordHash|tokenHash|locale/i,
    );
  });

  it("resolves the account case-insensitively", async () => {
    await createTestUser({ email });

    const response = await login("USER@Example.COM");

    expect(response.status).toBe(200);
    expect(response.body.user.email).toBe(email);
  });

  it("returns the same generic failure for unknown email and wrong password", async () => {
    await createTestUser({ email });

    const unknown = await login("nobody@example.com");
    const wrongPassword = await login(email, "wrong password!");

    expect(unknown.status).toBe(401);
    expect(wrongPassword.status).toBe(401);
    expect(unknown.body).toEqual({
      error: { code: "INVALID_CREDENTIALS", message: expect.any(String) },
    });
    expect(wrongPassword.body).toEqual(unknown.body);
  });

  it("returns the same generic failure for an inactive user", async () => {
    const user = await createTestUser({ email });
    await setUserActive(user.id, false);

    const inactive = await login();
    const unknown = await login("nobody@example.com");

    expect(inactive.status).toBe(401);
    expect(inactive.body).toEqual(unknown.body);
    await expect(prisma.userSession.count()).resolves.toBe(0);
  });

  it("creates a distinct session and token family for every login", async () => {
    await createTestUser({ email });

    const first = await login();
    const second = await login();

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body.session.id).not.toBe(second.body.session.id);

    const sessions = await prisma.userSession.findMany();
    const tokens = await prisma.refreshToken.findMany();
    expect(sessions).toHaveLength(2);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]?.tokenFamilyId).not.toBe(tokens[1]?.tokenFamilyId);
  });

  it("persists supplied device metadata", async () => {
    await createTestUser({ email });

    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email,
        password,
        device: {
          deviceId: "device-1",
          label: "Pixel",
          platform: "android",
          appVersion: "1.2.3",
        },
      });

    expect(response.status).toBe(200);
    expect(response.body.session.device).toEqual({
      deviceId: "device-1",
      label: "Pixel",
      platform: "android",
      appVersion: "1.2.3",
    });

    const session = await prisma.userSession.findUniqueOrThrow({
      where: { id: response.body.session.id },
    });
    expect(session.deviceId).toBe("device-1");
    expect(session.platform).toBe("android");
  });

  it("rehashes a password stored with outdated Argon2 parameters", async () => {
    const lowCostHash = await argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 8_192,
      timeCost: 1,
      parallelism: 1,
      hashLength: 32,
    });
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: lowCostHash,
        displayName: "Test User",
        timezone: "Asia/Tehran",
      },
    });

    const response = await login();
    expect(response.status).toBe(200);

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(updated.passwordHash).not.toBe(lowCostHash);

    const productionService = createPasswordService(PRODUCTION_ARGON2_OPTIONS);
    expect(productionService.needsRehash(updated.passwordHash)).toBe(false);
    await expect(
      productionService.verify(updated.passwordHash, password),
    ).resolves.toBe(true);
  });

  it("rejects an invalid payload", async () => {
    const response = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "not-an-email", password: "short" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
