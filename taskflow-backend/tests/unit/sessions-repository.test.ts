import { beforeEach, describe, expect, it, vi } from "vitest";

const { prismaMock, transactionMock, lockAuthOperationMock, lockUserSessionsMock } =
  vi.hoisted(() => ({
    prismaMock: {
      userSession: { findMany: vi.fn() },
      $transaction: vi.fn(),
    },
    transactionMock: vi.fn(),
    lockAuthOperationMock: vi.fn(),
    lockUserSessionsMock: vi.fn(),
  }));

vi.mock("../../src/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../src/modules/auth/auth.repository", () => ({
  lockAuthOperation: lockAuthOperationMock,
  lockUserSessions: lockUserSessionsMock,
}));

import {
  listSessions,
  revokeAllSessions,
  revokeSession,
} from "../../src/modules/sessions/sessions.repository";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CURRENT_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_SESSION_ID = "33333333-3333-4333-8333-333333333333";
const EXPIRED_SESSION_ID = "44444444-4444-4444-8444-444444444444";
const REVOKED_SESSION_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-12-12T12:00:00.000Z");

function sessionRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    userId: USER_ID,
    expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    revokedAt: null,
    ...overrides,
  };
}

function setTransaction(tx: Record<string, unknown>) {
  transactionMock.mockImplementation(
    async (callback: (transaction: typeof tx) => unknown) => callback(tx),
  );
  prismaMock.$transaction.mockImplementation(transactionMock);
}

beforeEach(() => {
  Object.values(prismaMock.userSession).forEach((mock) => mock.mockReset());
  prismaMock.$transaction.mockReset();
  transactionMock.mockReset();
  lockAuthOperationMock.mockReset();
  lockUserSessionsMock.mockReset();
});

describe("session repository", () => {
  it("lists by verified owner, applies the active predicate, and selects no private metadata", async () => {
    prismaMock.userSession.findMany.mockResolvedValue([]);

    await listSessions({
      userId: USER_ID,
      status: "active",
      limit: 20,
      cursor: null,
      now: NOW,
    });

    expect(prismaMock.userSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER_ID, revokedAt: null, expiresAt: { gt: NOW } },
        orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
        take: 21,
        select: {
          id: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
          revokedAt: true,
          revokedReason: true,
          deviceId: true,
          deviceLabel: true,
          platform: true,
          appVersion: true,
        },
      }),
    );
  });

  it("applies revoked/all filters and a keyset cursor without exposing the owner in the cursor", async () => {
    prismaMock.userSession.findMany.mockResolvedValue([]);
    const cursor = {
      id: OTHER_SESSION_ID,
      lastSeenAt: "2026-12-10T10:00:00.000Z",
    };

    await listSessions({
      userId: USER_ID,
      status: "revoked",
      limit: 10,
      cursor,
      now: NOW,
    });

    expect(prismaMock.userSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: USER_ID,
          revokedAt: { not: null },
          AND: [
            {
              OR: [
                { lastSeenAt: { lt: new Date(cursor.lastSeenAt) } },
                {
                  lastSeenAt: new Date(cursor.lastSeenAt),
                  id: { lt: OTHER_SESSION_ID },
                },
              ],
            },
          ],
        },
        take: 11,
      }),
    );

    await listSessions({
      userId: USER_ID,
      status: "all",
      limit: 10,
      cursor: null,
      now: NOW,
    });
    expect(prismaMock.userSession.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { userId: USER_ID } }),
    );
  });

  it("locks and revokes only the owner-scoped target and state-active refresh capability", async () => {
    const queryRaw = vi.fn().mockResolvedValue([
      {
        id: OTHER_SESSION_ID,
        user_id: USER_ID,
        revoked_at: null,
        revoked_reason: null,
      },
    ]);
    const userSessionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const refreshTokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      $queryRaw: queryRaw,
      userSession: { updateMany: userSessionUpdateMany },
      refreshToken: { updateMany: refreshTokenUpdateMany },
    };
    setTransaction(tx);

    await expect(
      revokeSession({
        userId: USER_ID,
        sessionId: OTHER_SESSION_ID,
        reason: "REVOKE",
        now: NOW,
      }),
    ).resolves.toBe(true);

    const [sql, sessionId, userId] = queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      string,
      string,
    ];
    expect(sql.join(" ")).toContain("WHERE id = ");
    expect(sql.join(" ")).toContain("AND user_id = ");
    expect(sql.join(" ")).toContain("FOR UPDATE");
    expect(sessionId).toBe(OTHER_SESSION_ID);
    expect(userId).toBe(USER_ID);
    expect(userSessionUpdateMany).toHaveBeenCalledWith({
      where: { id: OTHER_SESSION_ID, userId: USER_ID, revokedAt: null },
      data: { revokedAt: NOW, revokedReason: "REVOKE" },
    });
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: {
        sessionId: OTHER_SESSION_ID,
        userId: USER_ID,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: { revokedAt: NOW, revokedReason: "REVOKE" },
    });
  });

  it("does not disclose a foreign/missing row and performs no writes", async () => {
    const queryRaw = vi.fn().mockResolvedValue([]);
    const userSessionUpdateMany = vi.fn();
    const refreshTokenUpdateMany = vi.fn();
    setTransaction({
      $queryRaw: queryRaw,
      userSession: { updateMany: userSessionUpdateMany },
      refreshToken: { updateMany: refreshTokenUpdateMany },
    });

    await expect(
      revokeSession({
        userId: USER_ID,
        sessionId: OTHER_SESSION_ID,
        reason: "REVOKE",
        now: NOW,
      }),
    ).resolves.toBe(false);
    expect(userSessionUpdateMany).not.toHaveBeenCalled();
    expect(refreshTokenUpdateMany).not.toHaveBeenCalled();
  });

  it("keeps an already-revoked session reason unchanged on repeated deletion", async () => {
    const queryRaw = vi.fn().mockResolvedValue([
      {
        id: OTHER_SESSION_ID,
        user_id: USER_ID,
        revoked_at: new Date("2026-12-11T00:00:00Z"),
        revoked_reason: "PASSWORD_CHANGE",
      },
    ]);
    const userSessionUpdateMany = vi.fn();
    const refreshTokenUpdateMany = vi.fn();
    setTransaction({
      $queryRaw: queryRaw,
      userSession: { updateMany: userSessionUpdateMany },
      refreshToken: { updateMany: refreshTokenUpdateMany },
    });

    await expect(
      revokeSession({
        userId: USER_ID,
        sessionId: OTHER_SESSION_ID,
        reason: "REVOKE",
        now: NOW,
      }),
    ).resolves.toBe(true);
    expect(userSessionUpdateMany).not.toHaveBeenCalled();
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: {
        sessionId: OTHER_SESSION_ID,
        userId: USER_ID,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: { revokedAt: NOW, revokedReason: "PASSWORD_CHANGE" },
    });
  });

  it("serializes revoke-all and excludes current, expired, and revoked sessions", async () => {
    const userSessionUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const refreshTokenUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const tx = {
      userSession: { updateMany: userSessionUpdateMany },
      refreshToken: { updateMany: refreshTokenUpdateMany },
    };
    setTransaction(tx);
    lockUserSessionsMock.mockResolvedValue([
      sessionRow(CURRENT_SESSION_ID),
      sessionRow(OTHER_SESSION_ID),
      sessionRow(EXPIRED_SESSION_ID, { expiresAt: new Date("2026-12-11T00:00:00Z") }),
      sessionRow(REVOKED_SESSION_ID, {
        revokedAt: new Date("2026-12-10T00:00:00Z"),
        revokedReason: "LOGOUT",
      }),
    ]);

    await expect(
      revokeAllSessions({ userId: USER_ID, currentSessionId: CURRENT_SESSION_ID, now: NOW }),
    ).resolves.toBe(1);

    expect(lockAuthOperationMock).toHaveBeenCalledWith(tx, USER_ID);
    expect(lockUserSessionsMock).toHaveBeenCalledWith(tx, USER_ID);
    expect(lockAuthOperationMock.mock.invocationCallOrder[0]).toBeLessThan(
      lockUserSessionsMock.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    );
    expect(userSessionUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: USER_ID,
        id: { in: [OTHER_SESSION_ID] },
        revokedAt: null,
        expiresAt: { gt: NOW },
      },
      data: { revokedAt: NOW, revokedReason: "REVOKE_ALL" },
    });
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: USER_ID,
        sessionId: { in: [OTHER_SESSION_ID] },
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: { revokedAt: NOW, revokedReason: "REVOKE_ALL" },
    });
  });

  it("does not run bulk updates when no other active session exists", async () => {
    const userSessionUpdateMany = vi.fn();
    const refreshTokenUpdateMany = vi.fn();
    const tx = {
      userSession: { updateMany: userSessionUpdateMany },
      refreshToken: { updateMany: refreshTokenUpdateMany },
    };
    setTransaction(tx);
    lockUserSessionsMock.mockResolvedValue([sessionRow(CURRENT_SESSION_ID)]);

    await expect(
      revokeAllSessions({ userId: USER_ID, currentSessionId: CURRENT_SESSION_ID, now: NOW }),
    ).resolves.toBe(0);

    expect(userSessionUpdateMany).not.toHaveBeenCalled();
    expect(refreshTokenUpdateMany).not.toHaveBeenCalled();
  });
});
