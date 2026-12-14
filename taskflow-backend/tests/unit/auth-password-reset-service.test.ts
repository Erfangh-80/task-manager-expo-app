import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthService } from "../../src/modules/auth/auth.service";
import type { PasswordRecoveryRepository } from "../../src/modules/auth/password-reset.repository";
import type { PasswordResetEmailSender } from "../../src/modules/auth/password-reset-email";
import { hashPasswordResetToken } from "../../src/modules/auth/password-reset-token";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const RAW_TOKEN = "a".repeat(43);
const NOW = new Date("2026-12-12T12:00:00.000Z");
const ACCOUNT = {
  id: USER_ID,
  email: "user@example.com",
  displayName: "TaskFlow User",
  timezone: "Europe/Amsterdam",
  isActive: true,
  passwordHash: "old-hash",
  createdAt: NOW,
  updatedAt: NOW,
};

const { repository, password, emailSender, audit } = vi.hoisted(() => ({
  repository: {
    findUserByEmail: vi.fn(),
    findPasswordResetTokenByHash: vi.fn(),
    issuePasswordResetToken: vi.fn(),
    completePasswordReset: vi.fn(),
  },
  password: {
    hash: vi.fn(),
    verify: vi.fn(),
    needsRehash: vi.fn(),
  },
  emailSender: { send: vi.fn() },
  audit: {
    refreshReuseDetected: vi.fn(),
    passwordResetEmailDeliveryFailed: vi.fn(),
    passwordResetRequestProcessingFailed: vi.fn(),
  },
}));

function createService() {
  return createAuthService({
    password,
    audit,
    passwordRecoveryRepository: repository as PasswordRecoveryRepository,
    passwordResetEmailSender: emailSender as PasswordResetEmailSender,
    passwordResetTokenTtlSeconds: 1800,
    passwordResetUrl: "taskflow://password-reset-confirm",
    now: () => new Date(NOW),
  });
}

beforeEach(() => {
  for (const mock of Object.values(repository)) mock.mockReset();
  password.hash.mockReset();
  password.verify.mockReset();
  password.needsRehash.mockReset();
  emailSender.send.mockReset();
  emailSender.send.mockResolvedValue(undefined);
  audit.refreshReuseDetected.mockReset();
  audit.passwordResetEmailDeliveryFailed.mockReset();
  audit.passwordResetRequestProcessingFailed.mockReset();
});

describe("auth service password recovery", () => {
  it("issues only a token hash and schedules a link email without waiting for SMTP", async () => {
    repository.findUserByEmail.mockResolvedValue(ACCOUNT);
    repository.issuePasswordResetToken.mockResolvedValue(true);
    let finishDelivery: (() => void) | undefined;
    emailSender.send.mockReturnValue(
      new Promise<void>((resolve) => {
        finishDelivery = resolve;
      }),
    );

    await expect(
      createService().requestPasswordReset({ email: " User@Example.com " }),
    ).resolves.toBeUndefined();

    expect(repository.findUserByEmail).toHaveBeenCalledWith("user@example.com");
    expect(repository.issuePasswordResetToken).toHaveBeenCalledOnce();
    const issued = repository.issuePasswordResetToken.mock.calls[0]?.[0] as {
      userId: string;
      tokenHash: string;
      expiresAt: Date;
      now: Date;
    };
    expect(issued.userId).toBe(USER_ID);
    expect(issued.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(issued.expiresAt.toISOString()).toBe("2026-12-12T12:30:00.000Z");
    expect(issued.now).toEqual(NOW);
    expect(emailSender.send).toHaveBeenCalledWith({
      to: ACCOUNT.email,
      displayName: ACCOUNT.displayName,
      resetUrl: expect.stringContaining("taskflow://password-reset-confirm?token="),
      expiresInSeconds: 1800,
    });
    const mail = emailSender.send.mock.calls[0]?.[0] as { resetUrl: string };
    const rawToken = new URL(mail.resetUrl).searchParams.get("token");
    expect(rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hashPasswordResetToken(rawToken ?? "")).toBe(issued.tokenHash);

    finishDelivery?.();
  });

  it.each([
    { name: "unknown account", user: null },
    { name: "inactive account", user: { ...ACCOUNT, isActive: false } },
  ])("does not create a token or send email for an $name", async ({ user }) => {
    repository.findUserByEmail.mockResolvedValue(user);

    await expect(
      createService().requestPasswordReset({ email: "user@example.com" }),
    ).resolves.toBeUndefined();

    expect(repository.issuePasswordResetToken).not.toHaveBeenCalled();
    expect(emailSender.send).not.toHaveBeenCalled();
  });

  it("does not send a link when the repository recheck finds an inactive account", async () => {
    repository.findUserByEmail.mockResolvedValue(ACCOUNT);
    repository.issuePasswordResetToken.mockResolvedValue(false);

    await createService().requestPasswordReset({ email: ACCOUNT.email });

    expect(repository.issuePasswordResetToken).toHaveBeenCalledOnce();
    expect(emailSender.send).not.toHaveBeenCalled();
  });

  it("keeps lookup and persistence failures out of the generic request outcome", async () => {
    repository.findUserByEmail.mockRejectedValue(
      new Error("sensitive database connection detail"),
    );

    await expect(
      createService().requestPasswordReset({ email: ACCOUNT.email }),
    ).resolves.toBeUndefined();

    expect(audit.passwordResetRequestProcessingFailed).toHaveBeenCalledOnce();
    expect(emailSender.send).not.toHaveBeenCalled();
  });

  it("keeps SMTP rejection out of the public service outcome and records only a generic failure", async () => {
    repository.findUserByEmail.mockResolvedValue(ACCOUNT);
    repository.issuePasswordResetToken.mockResolvedValue(true);
    emailSender.send.mockRejectedValue(new Error("sensitive smtp connection detail"));

    await expect(
      createService().requestPasswordReset({ email: ACCOUNT.email }),
    ).resolves.toBeUndefined();
    await Promise.resolve();

    expect(audit.passwordResetEmailDeliveryFailed).toHaveBeenCalledOnce();
  });

  it("hashes the new password and passes only the token digest into atomic completion", async () => {
    const validToken = {
      userId: USER_ID,
      expiresAt: new Date(NOW.getTime() + 60_000),
      usedAt: null,
      invalidatedAt: null,
    };
    repository.findPasswordResetTokenByHash.mockResolvedValue(validToken);
    repository.completePasswordReset.mockResolvedValue(true);
    password.hash.mockResolvedValue("argon2-new-hash");

    await expect(
      createService().confirmPasswordReset({
        token: RAW_TOKEN,
        newPassword: " replacement password ",
      }),
    ).resolves.toEqual({ kind: "reset" });

    expect(password.hash).toHaveBeenCalledWith(" replacement password ");
    expect(repository.findPasswordResetTokenByHash).toHaveBeenCalledWith(
      expect.stringMatching(/^[0-9a-f]{64}$/),
    );
    const completion = repository.completePasswordReset.mock.calls[0]?.[0] as {
      userId: string;
      tokenHash: string;
      newPasswordHash: string;
      now: Date;
    };
    expect(completion).toEqual({
      userId: USER_ID,
      tokenHash: repository.findPasswordResetTokenByHash.mock.calls[0]?.[0],
      newPasswordHash: "argon2-new-hash",
      now: NOW,
    });
  });

  it.each([
    { name: "unknown", token: null },
    { name: "expired", token: { expiresAt: NOW, usedAt: null, invalidatedAt: null } },
    {
      name: "used",
      token: {
        expiresAt: new Date(NOW.getTime() + 60_000),
        usedAt: NOW,
        invalidatedAt: null,
      },
    },
    {
      name: "invalidated",
      token: {
        expiresAt: new Date(NOW.getTime() + 60_000),
        usedAt: null,
        invalidatedAt: NOW,
      },
    },
  ])("rejects an $name token before password hashing", async ({ token }) => {
    repository.findPasswordResetTokenByHash.mockResolvedValue(
      token === null ? null : { ...token, userId: USER_ID },
    );

    await expect(
      createService().confirmPasswordReset({
        token: RAW_TOKEN,
        newPassword: "replacement password",
      }),
    ).resolves.toEqual({ kind: "invalidToken" });

    expect(password.hash).not.toHaveBeenCalled();
    expect(repository.completePasswordReset).not.toHaveBeenCalled();
  });

  it("returns one generic invalid-token outcome when a competing reset already won", async () => {
    repository.findPasswordResetTokenByHash.mockResolvedValue({
      userId: USER_ID,
      expiresAt: new Date(NOW.getTime() + 60_000),
      usedAt: null,
      invalidatedAt: null,
    });
    password.hash.mockResolvedValue("argon2-new-hash");
    repository.completePasswordReset.mockResolvedValue(false);

    await expect(
      createService().confirmPasswordReset({
        token: RAW_TOKEN,
        newPassword: "replacement password",
      }),
    ).resolves.toEqual({ kind: "invalidToken" });
  });
});
