import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { resetAuthRateLimitBucketsForTests } from "../../src/middleware/auth-rate-limit";
import { env } from "../../src/config/env";
import { hashRefreshToken } from "../../src/modules/auth/refresh-token";
import { closeDatabase, createTestUser, prisma, resetDatabase } from "../helpers/test-db";

const app = createApp();
const PASSWORD = "correct horse battery";
const userAEmail = "sessions-a@example.com";
const userBEmail = "sessions-b@example.com";

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  session: { id: string };
}

async function login(email: string, label?: string): Promise<LoginResponse> {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .send({
      email,
      password: PASSWORD,
      ...(label ? { device: { label, platform: "ios", appVersion: "1.0.0" } } : {}),
    });

  expect(response.status).toBe(200);
  return response.body as LoginResponse;
}

function authRequest(method: "get" | "post" | "delete", path: string, accessToken?: string) {
  const builder = request(app)[method](path);
  return accessToken ? builder.set("Authorization", `Bearer ${accessToken}`) : builder;
}

function refreshTokenHash(rawToken: string): string {
  return hashRefreshToken(rawToken, env.AUTH_REFRESH_TOKEN_SECRET);
}

beforeEach(async () => {
  // Isolate process-local auth buckets; resetDatabase only clears SQL rows.
  resetAuthRateLimitBucketsForTests();
  await resetDatabase();
  await createTestUser({ email: userAEmail });
  await createTestUser({ email: userBEmail });
});

afterAll(async () => {
  await closeDatabase();
});

describe("GET /api/v1/sessions", () => {
  it("requires authentication and lists only the owner sessions with the approved fields", async () => {
    const first = await login(userAEmail, "First phone");
    const current = await login(userAEmail, "Current tablet");
    await login(userBEmail, "Other account device");

    const response = await authRequest("get", "/api/v1/sessions", current.accessToken);

    expect(response.status).toBe(200);
    expect(response.body.nextCursor).toBeNull();
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: first.session.id,
          isCurrent: false,
          status: "active",
          device: expect.objectContaining({ label: "First phone", platform: "ios" }),
        }),
        expect.objectContaining({
          id: current.session.id,
          isCurrent: true,
          status: "active",
          device: expect.objectContaining({ label: "Current tablet", platform: "ios" }),
        }),
      ]),
    );

    for (const item of response.body.items as Array<Record<string, unknown>>) {
      expect(Object.keys(item).sort()).toEqual(
        [
          "createdAt",
          "device",
          "expiresAt",
          "id",
          "isCurrent",
          "lastSeenAt",
          "revokedAt",
          "revokedReason",
          "status",
        ].sort(),
      );
    }
    expect(JSON.stringify(response.body)).not.toMatch(/ipFirstSeen|ipLastSeen|userAgent|tokenHash|refreshToken/i);
  });

  it("derives active, revoked, and expired status without mutating expiry rows", async () => {
    const current = await login(userAEmail);
    const expired = await prisma.userSession.create({
      data: {
        userId: (await prisma.user.findFirstOrThrow({ where: { email: userAEmail } })).id,
        expiresAt: new Date(Date.now() - 60_000),
        lastSeenAt: new Date(Date.now() - 86_400_000),
      },
    });
    const revoked = await prisma.userSession.create({
      data: {
        userId: (await prisma.user.findFirstOrThrow({ where: { email: userAEmail } })).id,
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: new Date(),
        revokedReason: "ADMIN",
      },
    });

    const allResponse = await authRequest("get", "/api/v1/sessions?status=all", current.accessToken);
    expect(allResponse.status).toBe(200);
    expect(allResponse.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: current.session.id, status: "active" }),
        expect.objectContaining({ id: expired.id, status: "expired", revokedAt: null }),
        expect.objectContaining({ id: revoked.id, status: "revoked", revokedReason: "ADMIN" }),
      ]),
    );

    const activeResponse = await authRequest("get", "/api/v1/sessions?status=active", current.accessToken);
    expect(activeResponse.body.items.map((item: { id: string }) => item.id)).toEqual([
      current.session.id,
    ]);

    const revokedResponse = await authRequest("get", "/api/v1/sessions?status=revoked", current.accessToken);
    expect(revokedResponse.body.items.map((item: { id: string }) => item.id)).toEqual([
      revoked.id,
    ]);
    const storedExpired = await prisma.userSession.findUniqueOrThrow({ where: { id: expired.id } });
    expect(storedExpired.revokedAt).toBeNull();
    expect(storedExpired.revokedReason).toBeNull();
  });

  it("paginates with an opaque cursor without duplicate rows in a stable dataset", async () => {
    const owner = await prisma.user.findFirstOrThrow({ where: { email: userAEmail } });
    const current = await login(userAEmail);
    await Promise.all(
      Array.from({ length: 24 }, (_, index) =>
        prisma.userSession.create({
          data: {
            userId: owner.id,
            expiresAt: new Date(Date.now() + 86_400_000),
            lastSeenAt: new Date(Date.now() - (index + 1) * 1000),
          },
        }),
      ),
    );

    const firstPage = await authRequest(
      "get",
      "/api/v1/sessions?status=all&limit=20",
      current.accessToken,
    );
    expect(firstPage.status).toBe(200);
    expect(firstPage.body.items).toHaveLength(20);
    expect(typeof firstPage.body.nextCursor).toBe("string");

    const secondPage = await authRequest(
      "get",
      `/api/v1/sessions?status=all&limit=20&cursor=${encodeURIComponent(firstPage.body.nextCursor)}`,
      current.accessToken,
    );
    expect(secondPage.status).toBe(200);
    expect(firstPage.body.items.map((item: { id: string }) => item.id)).not.toEqual(
      expect.arrayContaining(secondPage.body.items.map((item: { id: string }) => item.id)),
    );
    expect(new Set([...firstPage.body.items, ...secondPage.body.items].map((item: { id: string }) => item.id)).size)
      .toBe(firstPage.body.items.length + secondPage.body.items.length);
  });

  it("rejects missing or malformed authentication and invalid query values", async () => {
    const missing = await authRequest("get", "/api/v1/sessions");
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe("UNAUTHORIZED");

    const malformed = await request(app)
      .get("/api/v1/sessions")
      .set("Authorization", "Bearer invalid-token");
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe("UNAUTHORIZED");

    const invalidQuery = await authRequest(
      "get",
      "/api/v1/sessions?status=unknown",
      (await login(userAEmail)).accessToken,
    );
    expect(invalidQuery.status).toBe(400);
    expect(invalidQuery.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("DELETE /api/v1/sessions/:sessionId", () => {
  it("revokes another active session with REVOKE and prevents refresh while its access token remains valid", async () => {
    const target = await login(userAEmail, "Old phone");
    const current = await login(userAEmail, "Current phone");

    const response = await authRequest(
      "delete",
      `/api/v1/sessions/${target.session.id}`,
      current.accessToken,
    );

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    const storedSession = await prisma.userSession.findUniqueOrThrow({ where: { id: target.session.id } });
    expect(storedSession.revokedReason).toBe("REVOKE");
    const storedToken = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: refreshTokenHash(target.refreshToken) },
    });
    expect(storedToken.revokedReason).toBe("REVOKE");

    const stillValidAccess = await authRequest("get", "/api/v1/auth/me", target.accessToken);
    expect(stillValidAccess.status).toBe(200);
    const refresh = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: target.refreshToken });
    expect(refresh.status).toBe(401);
    expect(refresh.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("uses LOGOUT semantics and clears refresh capability when deleting the current session", async () => {
    const current = await login(userAEmail, "This device");

    const response = await authRequest(
      "delete",
      `/api/v1/sessions/${current.session.id}`,
      current.accessToken,
    );

    expect(response.status).toBe(204);
    const session = await prisma.userSession.findUniqueOrThrow({ where: { id: current.session.id } });
    expect(session.revokedReason).toBe("LOGOUT");
    const token = await prisma.refreshToken.findUniqueOrThrow({
      where: { tokenHash: refreshTokenHash(current.refreshToken) },
    });
    expect(token.revokedReason).toBe("LOGOUT");
    const refresh = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: current.refreshToken });
    expect(refresh.status).toBe(401);
  });

  it("explicitly revokes an expired owned session, but preserves an existing revocation reason", async () => {
    const current = await login(userAEmail);
    const owner = await prisma.user.findFirstOrThrow({ where: { email: userAEmail } });
    const expired = await prisma.userSession.create({
      data: { userId: owner.id, expiresAt: new Date(Date.now() - 1000) },
    });
    const alreadyRevoked = await prisma.userSession.create({
      data: {
        userId: owner.id,
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: new Date(),
        revokedReason: "PASSWORD_CHANGE",
      },
    });

    await authRequest("delete", `/api/v1/sessions/${expired.id}`, current.accessToken).expect(204);
    await authRequest("delete", `/api/v1/sessions/${alreadyRevoked.id}`, current.accessToken).expect(204);

    const expiredAfterDelete = await prisma.userSession.findUniqueOrThrow({ where: { id: expired.id } });
    expect(expiredAfterDelete.revokedReason).toBe("REVOKE");
    const revokedAfterRepeat = await prisma.userSession.findUniqueOrThrow({ where: { id: alreadyRevoked.id } });
    expect(revokedAfterRepeat.revokedReason).toBe("PASSWORD_CHANGE");
  });

  it("returns the same 404 for foreign and missing sessions", async () => {
    const target = await login(userBEmail);
    const current = await login(userAEmail);
    const missingId = "77777777-7777-4777-8777-777777777777";

    const foreign = await authRequest("delete", `/api/v1/sessions/${target.session.id}`, current.accessToken);
    const missing = await authRequest("delete", `/api/v1/sessions/${missingId}`, current.accessToken);

    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe("NOT_FOUND");
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual(foreign.body);
    expect(JSON.stringify(foreign.body)).not.toContain(target.session.id);
  });

  it("rejects missing authentication and malformed session IDs", async () => {
    const unauthenticated = await authRequest("delete", "/api/v1/sessions/not-a-uuid");
    expect(unauthenticated.status).toBe(401);

    const current = await login(userAEmail);
    const malformed = await authRequest("delete", "/api/v1/sessions/not-a-uuid", current.accessToken);
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("POST /api/v1/sessions/revoke-all", () => {
  it("revokes only active other sessions, counts session rows, and preserves current/expired/revoked rows", async () => {
    const first = await login(userAEmail, "Other one");
    const second = await login(userAEmail, "Other two");
    const current = await login(userAEmail, "Current");
    const owner = await prisma.user.findFirstOrThrow({ where: { email: userAEmail } });
    const expired = await prisma.userSession.create({
      data: {
        userId: owner.id,
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    const alreadyRevoked = await prisma.userSession.create({
      data: {
        userId: owner.id,
        expiresAt: new Date(Date.now() + 86_400_000),
        revokedAt: new Date(),
        revokedReason: "ADMIN",
      },
    });

    const response = await authRequest("post", "/api/v1/sessions/revoke-all", current.accessToken);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ revokedCount: 2 });
    for (const sessionId of [first.session.id, second.session.id]) {
      const session = await prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } });
      expect(session.revokedReason).toBe("REVOKE_ALL");
    }
    const currentAfter = await prisma.userSession.findUniqueOrThrow({ where: { id: current.session.id } });
    const expiredAfter = await prisma.userSession.findUniqueOrThrow({ where: { id: expired.id } });
    const revokedAfter = await prisma.userSession.findUniqueOrThrow({ where: { id: alreadyRevoked.id } });
    expect(currentAfter.revokedAt).toBeNull();
    expect(expiredAfter.revokedAt).toBeNull();
    expect(revokedAfter.revokedReason).toBe("ADMIN");
    const currentRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: current.refreshToken });
    expect(currentRefresh.status).toBe(200);
  });

  it("serializes concurrent refresh and revoke-all so a revoked session cannot keep renewable capability", async () => {
    const current = await login(userAEmail, "Current");
    const other = await login(userAEmail, "Other");

    const [refreshResponse, revokeResponse] = await Promise.all([
      request(app).post("/api/v1/auth/refresh").send({ refreshToken: other.refreshToken }),
      authRequest("post", "/api/v1/sessions/revoke-all", current.accessToken),
    ]);

    expect(revokeResponse.status).toBe(200);
    expect(revokeResponse.body).toEqual({ revokedCount: 1 });
    expect([200, 401]).toContain(refreshResponse.status);
    const revoked = await prisma.userSession.findUniqueOrThrow({ where: { id: other.session.id } });
    expect(revoked.revokedReason).toBe("REVOKE_ALL");
    const stateActive = await prisma.refreshToken.count({
      where: {
        sessionId: other.session.id,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
    });
    expect(stateActive).toBe(0);
    if (refreshResponse.status === 200) {
      const afterRevoke = await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: refreshResponse.body.refreshToken });
      expect(afterRevoke.status).toBe(401);
      expect(afterRevoke.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    }
  });
});
