import { beforeEach, describe, expect, it, vi } from "vitest";

const { repository, transactionMock, passwordMock } = vi.hoisted(() => ({
  repository: {
    createUser: vi.fn(),
    findUserByEmail: vi.fn(),
    findUserById: vi.fn(),
    lockAuthOperation: vi.fn(),
    lockRefreshTokenByHash: vi.fn(),
    lockSession: vi.fn(),
    lockSessionAndUser: vi.fn(),
    lockUserForUpdate: vi.fn(),
    lockUserSessions: vi.fn(),
    findRefreshTokenByHash: vi.fn(),
    createRefreshToken: vi.fn(),
    createSession: vi.fn(),
    markReuseDetected: vi.fn(),
    markTokenRotated: vi.fn(),
    revokeExpiredStateActiveTokens: vi.fn(),
    revokeOtherSessionsAndTokens: vi.fn(),
    revokeSession: vi.fn(),
    revokeSessionTokens: vi.fn(),
    revokeToken: vi.fn(),
    touchSession: vi.fn(),
    updatePasswordHashIfUnchanged: vi.fn(),
  },
  transactionMock: vi.fn(),
  passwordMock: {
    hash: vi.fn(),
    verify: vi.fn(),
    needsRehash: vi.fn(),
  },
}));

vi.mock("../../src/db/prisma", () => ({
  prisma: { $transaction: transactionMock },
}));

vi.mock("../../src/modules/auth/auth.repository", () => repository);

import { createAuthService } from "../../src/modules/auth/auth.service";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CURRENT_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_SESSION_ID = "33333333-3333-4333-8333-333333333333";
const CURRENT_HASH = "verified-current-hash";
const NEXT_HASH = "argon2id-new-hash";
const input = {
  currentPassword: "the current password",
  newPassword: "the replacement password",
};

function setupPasswordChange() {
  const tx = {};
  transactionMock.mockImplementation(async (callback: (transaction: unknown) => unknown) =>
    callback(tx),
  );
  passwordMock.verify.mockResolvedValue(true);
  passwordMock.hash.mockResolvedValue(NEXT_HASH);
  repository.findUserById.mockResolvedValue({ id: USER_ID, passwordHash: CURRENT_HASH });
  repository.lockUserSessions.mockResolvedValue([
    {
      id: OTHER_SESSION_ID,
      userId: USER_ID,
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      revokedAt: null,
    },
    {
      id: CURRENT_SESSION_ID,
      userId: USER_ID,
      expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      revokedAt: null,
    },
  ]);
  repository.lockUserForUpdate.mockResolvedValue({
    id: USER_ID,
    passwordHash: CURRENT_HASH,
    isActive: true,
  });
  repository.updatePasswordHashIfUnchanged.mockResolvedValue(1);
  repository.revokeOtherSessionsAndTokens.mockResolvedValue(undefined);
  return createAuthService({ password: passwordMock, audit: { refreshReuseDetected: vi.fn() } });
}

beforeEach(() => {
  for (const mock of Object.values(repository)) mock.mockReset();
  transactionMock.mockReset();
  passwordMock.hash.mockReset();
  passwordMock.verify.mockReset();
  passwordMock.needsRehash.mockReset();
});

describe("auth service password change", () => {
  it("returns unauthorized without hashing when the authenticated owner is missing", async () => {
    const service = setupPasswordChange();
    repository.findUserById.mockResolvedValue(null);

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "unauthorized" });

    expect(passwordMock.verify).not.toHaveBeenCalled();
    expect(passwordMock.hash).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it("rejects an incorrect current password without writing or revoking anything", async () => {
    const service = setupPasswordChange();
    passwordMock.verify.mockResolvedValue(false);

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "invalidCurrentPassword" });

    expect(passwordMock.verify).toHaveBeenCalledWith(CURRENT_HASH, input.currentPassword);
    expect(passwordMock.hash).not.toHaveBeenCalled();
    expect(transactionMock).not.toHaveBeenCalled();
    expect(repository.revokeOtherSessionsAndTokens).not.toHaveBeenCalled();
  });

  it("atomically stores the new hash and revokes other session capability", async () => {
    const service = setupPasswordChange();

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "changed" });

    expect(passwordMock.hash).toHaveBeenCalledWith(input.newPassword);
    expect(transactionMock).toHaveBeenCalledOnce();
    expect(repository.lockAuthOperation).toHaveBeenCalledWith(expect.anything(), USER_ID);
    expect(repository.lockUserSessions).toHaveBeenCalledWith(expect.anything(), USER_ID);
    expect(repository.lockUserForUpdate).toHaveBeenCalledWith(expect.anything(), USER_ID);
    expect(repository.updatePasswordHashIfUnchanged).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      CURRENT_HASH,
      NEXT_HASH,
    );
    expect(repository.revokeOtherSessionsAndTokens).toHaveBeenCalledWith(
      expect.anything(),
      USER_ID,
      CURRENT_SESSION_ID,
    );
    expect(repository.lockAuthOperation.mock.invocationCallOrder[0]).toBeLessThan(
      repository.lockUserSessions.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
    expect(repository.lockUserSessions.mock.invocationCallOrder[0]).toBeLessThan(
      repository.lockUserForUpdate.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
    expect(repository.updatePasswordHashIfUnchanged.mock.invocationCallOrder[0]).toBeLessThan(
      repository.revokeOtherSessionsAndTokens.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
  });

  it("rejects a stale verified hash without changing password or session state", async () => {
    const service = setupPasswordChange();
    repository.lockUserForUpdate.mockResolvedValue({
      id: USER_ID,
      passwordHash: "changed-by-another-request",
      isActive: true,
    });

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "invalidCurrentPassword" });

    expect(repository.updatePasswordHashIfUnchanged).not.toHaveBeenCalled();
    expect(repository.revokeOtherSessionsAndTokens).not.toHaveBeenCalled();
  });

  it("rejects a token session not owned by the user without persisting changes", async () => {
    const service = setupPasswordChange();
    repository.lockUserSessions.mockResolvedValue([
      {
        id: OTHER_SESSION_ID,
        userId: USER_ID,
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
        revokedAt: null,
      },
    ]);

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "unauthorized" });

    expect(repository.lockUserForUpdate).not.toHaveBeenCalled();
    expect(repository.updatePasswordHashIfUnchanged).not.toHaveBeenCalled();
    expect(repository.revokeOtherSessionsAndTokens).not.toHaveBeenCalled();
  });

  it("does not revoke sessions when the conditional hash update does not win", async () => {
    const service = setupPasswordChange();
    repository.updatePasswordHashIfUnchanged.mockResolvedValue(0);

    await expect(
      service.changePassword(USER_ID, CURRENT_SESSION_ID, input),
    ).resolves.toEqual({ kind: "invalidCurrentPassword" });

    expect(repository.revokeOtherSessionsAndTokens).not.toHaveBeenCalled();
  });
});
