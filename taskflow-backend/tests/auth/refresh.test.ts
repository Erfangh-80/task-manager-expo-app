import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { env } from "../../src/config/env";
import { verifyAccessToken } from "../../src/modules/auth/access-token";
import { hashRefreshToken } from "../../src/modules/auth/refresh-token";
import {
  closeDatabase,
  createTestUser,
  prisma,
  resetDatabase,
  setUserActive,
} from "../helpers/test-db";

const app = createApp();
const email = "user@example.com";
const password = "correct horse battery";

async function login(): Promise<{
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}> {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password });

  expect(response.status).toBe(200);

  return {
    accessToken: response.body.accessToken,
    refreshToken: response.body.refreshToken,
    sessionId: response.body.session.id,
  };
}

function refresh(refreshToken: string) {
  return request(app).post("/api/v1/auth/refresh").send({ refreshToken });
}

function tokenHash(raw: string): string {
  return hashRefreshToken(raw, env.AUTH_REFRESH_TOKEN_SECRET);
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/auth/refresh", () => {
  it("rotates the token without extending the session", async () => {
    await createTestUser({ email });
    const session = await login();

    const before = await prisma.userSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });

    const response = await refresh(session.refreshToken);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(["accessToken", "refreshToken"]);
    expect(response.body.refreshToken).not.toBe(session.refreshToken);

    const claims = verifyAccessToken(response.body.accessToken);
    expect(claims.sid).toBe(session.sessionId);

    const after = await prisma.userSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });
    expect(after.expiresAt.getTime()).toBe(before.expiresAt.getTime());

    const oldRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenHash(session.refreshToken) },
    });
    const newRow = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenHash(response.body.refreshToken) },
    });

    expect(oldRow.usedAt).not.toBeNull();
    expect(oldRow.revokedAt).toBeNull();
    expect(oldRow.replacedByTokenId).toBe(newRow.id);
    expect(newRow.parentTokenId).toBe(oldRow.id);
    expect(newRow.sessionId).toBe(oldRow.sessionId);
    expect(newRow.tokenFamilyId).toBe(oldRow.tokenFamilyId);
    expect(newRow.expiresAt.getTime()).toBe(before.expiresAt.getTime());
  });

  it("detects reuse of a rotated token and revokes the session", async () => {
    await createTestUser({ email });
    const session = await login();
    const rotated = await refresh(session.refreshToken);
    expect(rotated.status).toBe(200);

    const reuse = await refresh(session.refreshToken);

    expect(reuse.status).toBe(401);
    expect(reuse.body).toEqual({
      error: { code: "SESSION_COMPROMISED", message: expect.any(String) },
    });

    const presented = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenHash(session.refreshToken) },
    });
    expect(presented.reuseDetectedAt).not.toBeNull();

    const revoked = await prisma.userSession.findUniqueOrThrow({
      where: { id: session.sessionId },
    });
    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.revokedReason).toBe("REUSE_DETECTED");

    const tokens = await prisma.refreshToken.findMany({
      where: { sessionId: session.sessionId },
    });
    expect(tokens.every((token) => token.revokedReason === "REUSE_DETECTED")).toBe(true);

    const afterRevocation = await refresh(rotated.body.refreshToken);
    expect(afterRevocation.status).toBe(401);
    expect(afterRevocation.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("rejects an expired token and marks it EXPIRED", async () => {
    await createTestUser({ email });
    const session = await login();

    await prisma.refreshToken.updateMany({
      where: { tokenHash: tokenHash(session.refreshToken) },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const response = await refresh(session.refreshToken);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    const token = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: tokenHash(session.refreshToken) },
    });
    expect(token.revokedAt).not.toBeNull();
    expect(token.revokedReason).toBe("EXPIRED");
  });

  it("rejects a token whose session is expired", async () => {
    await createTestUser({ email });
    const session = await login();

    await prisma.userSession.update({
      where: { id: session.sessionId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const response = await refresh(session.refreshToken);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("rejects a refresh for an inactive user without rotating", async () => {
    const user = await createTestUser({ email });
    const session = await login();
    await setUserActive(user.id, false);

    const response = await refresh(session.refreshToken);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    const tokens = await prisma.refreshToken.findMany({
      where: { sessionId: session.sessionId },
    });
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.usedAt).toBeNull();
    expect(tokens[0]?.revokedAt).toBeNull();
  });

  it("returns INVALID_REFRESH_TOKEN for a missing token", async () => {
    const response = await request(app).post("/api/v1/auth/refresh").send({});

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("returns VALIDATION_ERROR for malformed JSON", async () => {
    const response = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Content-Type", "application/json")
      .send("{not-json");

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("allows exactly one of two concurrent refreshes", async () => {
    await createTestUser({ email });
    const session = await login();

    const [first, second] = await Promise.all([
      refresh(session.refreshToken),
      refresh(session.refreshToken),
    ]);

    const statuses = [first.status, second.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 401]);

    const rejected = first.status === 401 ? first : second;
    expect(rejected.body.error.code).toBe("SESSION_COMPROMISED");

    const activeTokens = await prisma.refreshToken.count({
      where: {
        sessionId: session.sessionId,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
    });
    expect(activeTokens).toBe(0);
  });
});
