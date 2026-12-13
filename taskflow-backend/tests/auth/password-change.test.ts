import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { env } from "../../src/config/env";
import { createPasswordService } from "../../src/modules/auth/password";
import { hashRefreshToken } from "../../src/modules/auth/refresh-token";
import { closeDatabase, createTestUser, prisma, resetDatabase } from "../helpers/test-db";

const app = createApp();
app.set("trust proxy", 1);
const passwordService = createPasswordService();
let loginClientNumber = 0;
const email = "password-change@example.com";
const currentPassword = "correct horse battery";
const newPassword = "another secure password";

interface LoginSession {
  accessToken: string;
  refreshToken: string;
  session: { id: string };
}

async function login(accountEmail = email, password = currentPassword): Promise<LoginSession> {
  loginClientNumber += 1;
  const response = await request(app)
    .post("/api/v1/auth/login")
    .set("X-Forwarded-For", `198.51.100.${loginClientNumber}`)
    .send({ email: accountEmail, password });

  expect(response.status).toBe(200);
  return response.body as LoginSession;
}

function changePassword(
  accessToken: string | undefined,
  current: string,
  next: string,
) {
  const requestBuilder = request(app)
    .post("/api/v1/auth/password/change")
    .send({ currentPassword: current, newPassword: next });

  return accessToken
    ? requestBuilder.set("Authorization", `Bearer ${accessToken}`)
    : requestBuilder;
}

function storedRefreshToken(rawToken: string) {
  return prisma.refreshToken.findUniqueOrThrow({
    where: {
      tokenHash: hashRefreshToken(rawToken, env.AUTH_REFRESH_TOKEN_SECRET),
    },
  });
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("POST /api/v1/auth/password/change", () => {
  it("changes the password, keeps the caller session, revokes other sessions, and preserves the access-token window", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const otherOwner = await createTestUser({
      email: "unrelated-owner@example.com",
      password: "unrelated owner password",
    });
    const current = await login();
    const otherSession = await login();
    const unrelated = await login("unrelated-owner@example.com", "unrelated owner password");

    const response = await changePassword(
      current.accessToken,
      currentPassword,
      newPassword,
    );

    expect(response.status).toBe(204);
    expect(response.text).toBe("");

    const updatedOwner = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
    expect(updatedOwner.passwordHash).not.toBe(currentPassword);
    await expect(passwordService.verify(updatedOwner.passwordHash, newPassword)).resolves.toBe(
      true,
    );
    await expect(
      passwordService.verify(updatedOwner.passwordHash, currentPassword),
    ).resolves.toBe(false);

    const currentSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: current.session.id },
    });
    expect(currentSession.revokedAt).toBeNull();
    expect(currentSession.revokedReason).toBeNull();
    const currentRefresh = await storedRefreshToken(current.refreshToken);
    expect(currentRefresh.revokedAt).toBeNull();
    expect(currentRefresh.revokedReason).toBeNull();

    const revokedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: otherSession.session.id },
    });
    expect(revokedSession.revokedAt).not.toBeNull();
    expect(revokedSession.revokedReason).toBe("PASSWORD_CHANGE");
    const revokedRefresh = await storedRefreshToken(otherSession.refreshToken);
    expect(revokedRefresh.revokedAt).not.toBeNull();
    expect(revokedRefresh.revokedReason).toBe("PASSWORD_CHANGE");

    const otherOwnerAfter = await prisma.user.findUniqueOrThrow({
      where: { id: otherOwner.id },
    });
    expect(otherOwnerAfter.passwordHash).not.toBe(updatedOwner.passwordHash);
    const unrelatedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: unrelated.session.id },
    });
    expect(unrelatedSession.revokedAt).toBeNull();
    expect((await storedRefreshToken(unrelated.refreshToken)).revokedAt).toBeNull();

    // Access-token authentication remains stateless until exp; refresh capability does not.
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${otherSession.accessToken}`)
      .expect(200);
    const otherRefreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: otherSession.refreshToken });
    expect(otherRefreshResponse.status).toBe(401);

    const currentRefreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: current.refreshToken });
    expect(currentRefreshResponse.status).toBe(200);
  });

  it("returns INVALID_CURRENT_PASSWORD and leaves the hash and session state unchanged", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    const otherSession = await login();
    const originalHash = owner.passwordHash;

    const response = await changePassword(
      current.accessToken,
      "incorrect current password",
      newPassword,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect(JSON.stringify(response.body)).not.toContain("incorrect current password");
    expect(JSON.stringify(response.body)).not.toContain(newPassword);
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).passwordHash,
    ).toBe(originalHash);

    for (const sessionId of [current.session.id, otherSession.session.id]) {
      const session = await prisma.userSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
      expect(session.revokedAt).toBeNull();
    }
    expect((await storedRefreshToken(current.refreshToken)).revokedAt).toBeNull();
    expect((await storedRefreshToken(otherSession.refreshToken)).revokedAt).toBeNull();
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${current.accessToken}`)
      .expect(200);
  });

  it("rejects an unchanged password before mutation", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    const originalHash = owner.passwordHash;

    const response = await changePassword(
      current.accessToken,
      currentPassword,
      currentPassword,
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).passwordHash,
    ).toBe(originalHash);
    expect(
      (await prisma.userSession.findUniqueOrThrow({ where: { id: current.session.id } }))
        .revokedAt,
    ).toBeNull();
    expect((await storedRefreshToken(current.refreshToken)).revokedAt).toBeNull();
  });

  it("rejects missing and malformed bearer tokens without touching account state", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    const originalHash = owner.passwordHash;

    for (const token of [undefined, "not-a-jwt"]) {
      const response = await changePassword(token, currentPassword, newPassword);
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("UNAUTHORIZED");
    }

    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).passwordHash,
    ).toBe(originalHash);
    expect(
      (await prisma.userSession.findUniqueOrThrow({ where: { id: current.session.id } }))
        .revokedAt,
    ).toBeNull();
    expect((await storedRefreshToken(current.refreshToken)).revokedAt).toBeNull();
  });

  it("rolls back the password and session changes if refresh-token revocation fails", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    const otherSession = await login();
    const functionName = "taskflow_test_fail_password_change_revoke";
    const triggerName = "taskflow_test_password_change_revoke_failure";
    const originalHash = owner.passwordHash;

    try {
      await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION public.${functionName}()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
          IF NEW.revoked_reason = 'PASSWORD_CHANGE' THEN
            RAISE EXCEPTION 'intentional password-change test failure';
          END IF;
          RETURN NEW;
        END;
        $$
      `);
      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER ${triggerName}
        BEFORE UPDATE ON refresh_tokens
        FOR EACH ROW
        WHEN (NEW.revoked_reason = 'PASSWORD_CHANGE')
        EXECUTE FUNCTION public.${functionName}()
      `);

      const response = await changePassword(
        current.accessToken,
        currentPassword,
        newPassword,
      );
      expect(response.status).toBe(500);
    } finally {
      await prisma.$executeRawUnsafe(
        `DROP TRIGGER IF EXISTS ${triggerName} ON refresh_tokens`,
      );
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
    }

    expect(
      (await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).passwordHash,
    ).toBe(originalHash);
    for (const sessionId of [current.session.id, otherSession.session.id]) {
      expect(
        (await prisma.userSession.findUniqueOrThrow({ where: { id: sessionId } }))
          .revokedAt,
      ).toBeNull();
    }
    expect((await storedRefreshToken(otherSession.refreshToken)).revokedAt).toBeNull();
  });

  it("serializes a concurrent login so a newly issued other session cannot remain refreshable", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    loginClientNumber += 1;

    const [changeResponse, loginResponse] = await Promise.all([
      changePassword(current.accessToken, currentPassword, newPassword),
      request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", `198.51.100.${loginClientNumber}`)
        .send({ email, password: currentPassword }),
    ]);

    expect(changeResponse.status).toBe(204);
    expect([200, 401]).toContain(loginResponse.status);

    if (loginResponse.status === 200) {
      const newlyIssued = loginResponse.body as LoginSession;
      const session = await prisma.userSession.findUniqueOrThrow({
        where: { id: newlyIssued.session.id },
      });
      expect(session.revokedReason).toBe("PASSWORD_CHANGE");
      expect((await storedRefreshToken(newlyIssued.refreshToken)).revokedReason).toBe(
        "PASSWORD_CHANGE",
      );
    }

    const stateActiveOtherTokens = await prisma.refreshToken.count({
      where: {
        userId: owner.id,
        sessionId: { not: current.session.id },
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
    });
    expect(stateActiveOtherTokens).toBe(0);
    expect(
      (await prisma.userSession.findUniqueOrThrow({ where: { id: current.session.id } }))
        .revokedAt,
    ).toBeNull();
  });

  it("serializes concurrent refresh and password change without preserving another refresh capability", async () => {
    const owner = await createTestUser({ email, password: currentPassword });
    const current = await login();
    const otherSession = await login();

    const [changeResponse, refreshResponse] = await Promise.all([
      changePassword(current.accessToken, currentPassword, newPassword),
      request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: otherSession.refreshToken }),
    ]);

    expect(changeResponse.status).toBe(204);
    expect([200, 401]).toContain(refreshResponse.status);

    const revokedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: otherSession.session.id },
    });
    expect(revokedSession.revokedAt).not.toBeNull();
    expect(revokedSession.revokedReason).toBe("PASSWORD_CHANGE");
    const stateActiveOtherTokens = await prisma.refreshToken.count({
      where: {
        userId: owner.id,
        sessionId: otherSession.session.id,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
    });
    expect(stateActiveOtherTokens).toBe(0);

    const currentSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: current.session.id },
    });
    expect(currentSession.revokedAt).toBeNull();
    const activeCurrentTokens = await prisma.refreshToken.count({
      where: {
        userId: owner.id,
        sessionId: current.session.id,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
    });
    expect(activeCurrentTokens).toBeGreaterThan(0);
  });
});
