import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { hashRefreshToken } from "../../src/modules/auth/refresh-token";
import { env } from "../../src/config/env";
import { closeDatabase, createTestUser, prisma, resetDatabase } from "../helpers/test-db";

const app = createApp();
const email = "user@example.com";
const password = "correct horse battery";

async function login() {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .send({ email, password });

  expect(response.status).toBe(200);
  return response.body as {
    accessToken: string;
    refreshToken: string;
    session: { id: string };
  };
}

function logout(accessToken?: string) {
  const requestBuilder = request(app).post("/api/v1/auth/logout");
  return accessToken
    ? requestBuilder.set("Authorization", `Bearer ${accessToken}`)
    : requestBuilder;
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/auth/logout", () => {
  it("revokes the current session and its refresh tokens", async () => {
    await createTestUser({ email });
    const session = await login();

    const response = await logout(session.accessToken);

    expect(response.status).toBe(204);

    const stored = await prisma.userSession.findUniqueOrThrow({
      where: { id: session.session.id },
    });
    expect(stored.revokedAt).not.toBeNull();
    expect(stored.revokedReason).toBe("LOGOUT");

    const token = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: hashRefreshToken(session.refreshToken, env.AUTH_REFRESH_TOKEN_SECRET) },
    });
    expect(token.revokedAt).not.toBeNull();
    expect(token.revokedReason).toBe("LOGOUT");

    const refreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: session.refreshToken });
    expect(refreshResponse.status).toBe(401);
    expect(refreshResponse.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("keeps the already-issued access token valid until expiry", async () => {
    await createTestUser({ email });
    const session = await login();

    await logout(session.accessToken).expect(204);
    const secondLogout = await logout(session.accessToken);

    expect(secondLogout.status).toBe(204);
  });

  it("does not revoke other sessions", async () => {
    await createTestUser({ email });
    const first = await login();
    const second = await login();

    await logout(first.accessToken).expect(204);

    const refreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: second.refreshToken });

    expect(refreshResponse.status).toBe(200);
  });

  it("rejects a missing or invalid access token", async () => {
    const missing = await logout();
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("UNAUTHORIZED");

    const invalid = await logout("not-a-jwt");
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe("UNAUTHORIZED");
  });
});
