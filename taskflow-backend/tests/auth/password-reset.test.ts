import request from "supertest";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../../src/app";
import { env } from "../../src/config/env";
import { prisma } from "../../src/db/prisma";
import { createPasswordService } from "../../src/modules/auth/password";
import { hashRefreshToken } from "../../src/modules/auth/refresh-token";
import { createAuthService } from "../../src/modules/auth/auth.service";
import { hashPasswordResetToken } from "../../src/modules/auth/password-reset-token";
import type { PasswordResetEmail } from "../../src/modules/auth/password-reset-email";
import {
  closeDatabase,
  createTestUser,
  resetDatabase,
} from "../helpers/test-db";

const passwordService = createPasswordService();
const oldPassword = "correct horse battery";
const newPassword = "a replacement password with spaces ";
let clientNumber = 20;

interface LoginResult {
  accessToken: string;
  refreshToken: string;
  session: { id: string };
}

function createRecoveryHarness() {
  const messages: PasswordResetEmail[] = [];
  const sender = {
    send: vi.fn(async (message: PasswordResetEmail) => {
      messages.push(message);
    }),
  };
  const authService = createAuthService({ passwordResetEmailSender: sender });
  const app = createApp({ authService });
  app.set("trust proxy", 1);

  return { app, messages, sender, authService };
}

function nextClientIp(): string {
  clientNumber += 1;
  return `198.51.100.${clientNumber}`;
}

function requestReset(app: ReturnType<typeof createApp>, email: string) {
  return request(app)
    .post("/api/v1/auth/password/reset/request")
    .set("X-Forwarded-For", nextClientIp())
    .send({ email });
}

async function login(
  app: ReturnType<typeof createApp>,
  email: string,
  password = oldPassword,
): Promise<LoginResult> {
  const response = await request(app)
    .post("/api/v1/auth/login")
    .set("X-Forwarded-For", nextClientIp())
    .send({ email, password });

  expect(response.status).toBe(200);
  return response.body as LoginResult;
}

function tokenFromEmail(message: PasswordResetEmail): string {
  const token = new URL(message.resetUrl).searchParams.get("token");
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  return token ?? "";
}

async function waitForMessageCount(
  messages: PasswordResetEmail[],
  count: number,
): Promise<void> {
  await vi.waitFor(() => {
    expect(messages).toHaveLength(count);
  });
}

async function storedRefreshToken(rawToken: string) {
  return prisma.refreshToken.findUniqueOrThrow({
    where: {
      tokenHash: hashRefreshToken(rawToken, env.AUTH_REFRESH_TOKEN_SECRET),
    },
  });
}

beforeEach(async () => {
  clientNumber = 20;
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("password recovery PostgreSQL integration", () => {
  it("returns the same accepted response for active, inactive, and unknown addresses and only mails the active account", async () => {
    const active = await createTestUser({
      email: "recovery-active@example.com",
      password: oldPassword,
    });
    const inactive = await createTestUser({
      email: "recovery-inactive@example.com",
      password: oldPassword,
      isActive: false,
    });
    const { app, messages, authService } = createRecoveryHarness();

    const activeResponse = await requestReset(app, active.email);
    const inactiveResponse = await requestReset(app, inactive.email);
    const unknownResponse = await requestReset(app, "missing-recovery@example.com");

    const expectedBody = {
      message: "If an account exists for that email address, a reset link will be sent.",
    };
    for (const response of [activeResponse, inactiveResponse, unknownResponse]) {
      expect(response.status).toBe(202);
      expect(response.body).toEqual(expectedBody);
    }

    await waitForMessageCount(messages, 1);
    // Await the service's inactive/unknown branches to make persistence checks
    // deterministic while keeping the public HTTP response non-blocking.
    await authService.requestPasswordReset({ email: inactive.email });
    await authService.requestPasswordReset({ email: "missing-recovery@example.com" });
    expect(
      await prisma.passwordResetToken.count({
        where: { userId: active.id, usedAt: null, invalidatedAt: null },
      }),
    ).toBe(1);
    expect(await prisma.passwordResetToken.count({ where: { userId: inactive.id } })).toBe(0);

    const tokenRows = await prisma.passwordResetToken.findMany();
    expect(tokenRows).toHaveLength(1);
    expect(tokenRows[0]?.userId).toBe(active.id);
    const rawToken = tokenFromEmail(messages[0]!);
    expect(tokenRows[0]?.tokenHash).toBe(hashPasswordResetToken(rawToken));
    expect(tokenRows[0]?.tokenHash).not.toBe(rawToken);
  });

  it("replaces prior links, consumes one token, changes the password, and revokes every session with PASSWORD_RESET", async () => {
    const user = await createTestUser({ email: "recovery-reset@example.com", password: oldPassword });
    const harness = createRecoveryHarness();
    const sessionsApp = harness.app;
    const currentSession = await login(sessionsApp, user.email);
    const otherSession = await login(sessionsApp, user.email);

    await requestReset(sessionsApp, user.email).expect(202);
    await waitForMessageCount(harness.messages, 1);
    const firstToken = tokenFromEmail(harness.messages[0]!);

    await requestReset(sessionsApp, user.email).expect(202);
    await waitForMessageCount(harness.messages, 2);
    const secondToken = tokenFromEmail(harness.messages[1]!);
    expect(secondToken).not.toBe(firstToken);

    const firstStored = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: hashPasswordResetToken(firstToken) },
    });
    const secondStored = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: hashPasswordResetToken(secondToken) },
    });
    expect(firstStored.invalidatedAt).not.toBeNull();
    expect(secondStored.invalidatedAt).toBeNull();

    const oldTokenResponse = await request(sessionsApp)
      .post("/api/v1/auth/password/reset/confirm")
      .send({ token: firstToken, newPassword });
    expect(oldTokenResponse.status).toBe(400);
    expect(oldTokenResponse.body.error.code).toBe("INVALID_PASSWORD_RESET_TOKEN");

    const resetResponse = await request(sessionsApp)
      .post("/api/v1/auth/password/reset/confirm")
      .send({ token: secondToken, newPassword });
    expect(resetResponse.status).toBe(204);
    expect(resetResponse.text).toBe("");

    const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    await expect(passwordService.verify(updated.passwordHash, newPassword)).resolves.toBe(true);
    await expect(passwordService.verify(updated.passwordHash, oldPassword)).resolves.toBe(false);

    const consumed = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: hashPasswordResetToken(secondToken) },
    });
    expect(consumed.usedAt).not.toBeNull();

    const sessions = await prisma.userSession.findMany({ where: { userId: user.id } });
    expect(sessions).toHaveLength(2);
    expect(sessions.every((session) => session.revokedAt !== null)).toBe(true);
    expect(sessions.every((session) => session.revokedReason === "PASSWORD_RESET")).toBe(true);

    for (const rawToken of [currentSession.refreshToken, otherSession.refreshToken]) {
      const stored = await storedRefreshToken(rawToken);
      expect(stored.revokedAt).not.toBeNull();
      expect(stored.revokedReason).toBe("PASSWORD_RESET");
    }

    expect(
      await prisma.refreshToken.count({
        where: {
          userId: user.id,
          revokedAt: null,
          usedAt: null,
          replacedByTokenId: null,
        },
      }),
    ).toBe(0);

    // Stateless access JWTs keep their approved lifetime, while refresh stops.
    await request(sessionsApp)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${currentSession.accessToken}`)
      .expect(200);
    await request(sessionsApp)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: currentSession.refreshToken })
      .expect(401);

    await login(sessionsApp, user.email, newPassword);
    const reusingOldToken = await request(sessionsApp)
      .post("/api/v1/auth/login")
      .set("X-Forwarded-For", nextClientIp())
      .send({ email: user.email, password: oldPassword });
    expect(reusingOldToken.status).toBe(401);

  });

  it("allows at most one successful concurrent confirmation", async () => {
    const user = await createTestUser({ email: "recovery-race@example.com", password: oldPassword });
    const harness = createRecoveryHarness();
    await requestReset(harness.app, user.email).expect(202);
    await waitForMessageCount(harness.messages, 1);
    const token = tokenFromEmail(harness.messages[0]!);
    const body = { token, newPassword };

    const [first, second] = await Promise.all([
      request(harness.app).post("/api/v1/auth/password/reset/confirm").send(body),
      request(harness.app).post("/api/v1/auth/password/reset/confirm").send(body),
    ]);

    expect([first.status, second.status].sort()).toEqual([204, 400]);
    const success = first.status === 204 ? first : second;
    const failure = first.status === 400 ? first : second;
    expect(success.text).toBe("");
    expect(failure.body.error.code).toBe("INVALID_PASSWORD_RESET_TOKEN");
    const tokenRow = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: hashPasswordResetToken(token) },
    });
    expect(tokenRow.usedAt).not.toBeNull();
  });

  it("rolls back token consumption, password update, and session revocation when refresh revocation fails", async () => {
    const user = await createTestUser({ email: "recovery-rollback@example.com", password: oldPassword });
    const harness = createRecoveryHarness();
    const session = await login(harness.app, user.email);
    await requestReset(harness.app, user.email).expect(202);
    await waitForMessageCount(harness.messages, 1);
    const token = tokenFromEmail(harness.messages[0]!);
    const functionName = "taskflow_test_fail_password_reset_revoke";
    const triggerName = "taskflow_test_password_reset_revoke_failure";

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION public.${functionName}()
      RETURNS trigger
      LANGUAGE plpgsql
      AS $$
      BEGIN
        IF NEW.revoked_reason = 'PASSWORD_RESET' THEN
          RAISE EXCEPTION 'intentional password-reset integration failure';
        END IF;
        RETURN NEW;
      END;
      $$
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER ${triggerName}
      BEFORE UPDATE ON refresh_tokens
      FOR EACH ROW
      WHEN (NEW.revoked_reason = 'PASSWORD_RESET')
      EXECUTE FUNCTION public.${functionName}()
    `);

    let responseStatus: number | undefined;
    try {
      const response = await request(harness.app)
        .post("/api/v1/auth/password/reset/confirm")
        .send({ token, newPassword });
      responseStatus = response.status;
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${triggerName} ON refresh_tokens`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS public.${functionName}()`);
    }

    expect(responseStatus).toBe(500);
    const unchangedUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(unchangedUser.passwordHash).toBe(user.passwordHash);
    const unchangedToken = await prisma.passwordResetToken.findUniqueOrThrow({
      where: { tokenHash: hashPasswordResetToken(token) },
    });
    expect(unchangedToken.usedAt).toBeNull();
    expect(unchangedToken.invalidatedAt).toBeNull();
    const unchangedSession = await prisma.userSession.findUniqueOrThrow({
      where: { id: session.session.id },
    });
    expect(unchangedSession.revokedAt).toBeNull();
    expect((await storedRefreshToken(session.refreshToken)).revokedAt).toBeNull();
  });

  it("serializes a reset with concurrent login and refresh without leaving state-active refresh capability", async () => {
    const user = await createTestUser({ email: "recovery-concurrent-auth@example.com", password: oldPassword });
    const harness = createRecoveryHarness();
    const firstSession = await login(harness.app, user.email);
    const secondSession = await login(harness.app, user.email);
    await requestReset(harness.app, user.email).expect(202);
    await waitForMessageCount(harness.messages, 1);
    const token = tokenFromEmail(harness.messages[0]!);

    const [resetResponse, loginResponse, refreshResponse] = await Promise.all([
      request(harness.app)
        .post("/api/v1/auth/password/reset/confirm")
        .send({ token, newPassword }),
      request(harness.app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", nextClientIp())
        .send({ email: user.email, password: oldPassword }),
      request(harness.app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: secondSession.refreshToken }),
    ]);

    expect(resetResponse.status).toBe(204);
    expect([200, 401]).toContain(loginResponse.status);
    expect([200, 401]).toContain(refreshResponse.status);

    const sessions = await prisma.userSession.findMany({ where: { userId: user.id } });
    expect(sessions.length).toBeGreaterThanOrEqual(2);
    expect(sessions.every((session) => session.revokedReason === "PASSWORD_RESET")).toBe(true);
    expect(
      await prisma.refreshToken.count({
        where: {
          userId: user.id,
          revokedAt: null,
          usedAt: null,
          replacedByTokenId: null,
        },
      }),
    ).toBe(0);

    for (const session of [firstSession, secondSession]) {
      await request(harness.app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${session.accessToken}`)
        .expect(200);
    }

  });
});
