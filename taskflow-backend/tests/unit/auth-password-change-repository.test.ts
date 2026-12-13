import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/db/prisma", () => ({ prisma: {} }));

import {
  lockAuthOperation,
  lockUserSessions,
  revokeOtherSessionsAndTokens,
} from "../../src/modules/auth/auth.repository";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CURRENT_SESSION_ID = "22222222-2222-4222-8222-222222222222";

function transactionWith(queryResult: unknown = []) {
  const queryRaw = vi.fn(async () => queryResult);
  const userSessionUpdateMany = vi.fn().mockResolvedValue({ count: 2 });
  const refreshTokenUpdateMany = vi.fn().mockResolvedValue({ count: 3 });
  const tx = {
    $queryRaw: queryRaw,
    userSession: { updateMany: userSessionUpdateMany },
    refreshToken: { updateMany: refreshTokenUpdateMany },
  };
  return { tx, queryRaw, userSessionUpdateMany, refreshTokenUpdateMany };
}

describe("password-change persistence operations", () => {
  it("acquires a user-scoped transaction advisory lock from the UUID", async () => {
    const { tx, queryRaw } = transactionWith();

    await lockAuthOperation(tx as never, USER_ID);

    expect(queryRaw).toHaveBeenCalledOnce();
    const [sql, userId] = queryRaw.mock.calls[0] as unknown as [TemplateStringsArray, string];
    const query = sql.join(" ");
    expect(query).toContain("pg_advisory_xact_lock");
    expect(query).toContain("hashtextextended");
    expect(query).toMatch(/\)\s+IS NULL/i);
    expect(userId).toBe(USER_ID);
  });

  it("locks every owner session in deterministic order and maps the rows", async () => {
    const rows = [
      {
        id: CURRENT_SESSION_ID,
        user_id: USER_ID,
        expires_at: new Date("2027-01-01T00:00:00.000Z"),
        revoked_at: null,
      },
    ];
    const { tx, queryRaw } = transactionWith(rows);

    await expect(lockUserSessions(tx as never, USER_ID)).resolves.toEqual([
      {
        id: CURRENT_SESSION_ID,
        userId: USER_ID,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
        revokedAt: null,
      },
    ]);

    const [sql, userId] = queryRaw.mock.calls[0] as unknown as [TemplateStringsArray, string];
    const query = sql.join(" ");
    expect(query).toContain("WHERE user_id = ");
    expect(query).toContain("ORDER BY id ASC");
    expect(query).toContain("FOR UPDATE");
    expect(userId).toBe(USER_ID);
  });

  it("revokes only unrevoked other sessions and state-active refresh tokens", async () => {
    const { tx, userSessionUpdateMany, refreshTokenUpdateMany } = transactionWith();
    const now = new Date("2026-12-12T12:00:00.000Z");

    await revokeOtherSessionsAndTokens(
      tx as never,
      USER_ID,
      CURRENT_SESSION_ID,
      now,
    );

    expect(userSessionUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: USER_ID,
        id: { not: CURRENT_SESSION_ID },
        revokedAt: null,
      },
      data: { revokedAt: now, revokedReason: "PASSWORD_CHANGE" },
    });
    expect(refreshTokenUpdateMany).toHaveBeenCalledWith({
      where: {
        userId: USER_ID,
        sessionId: { not: CURRENT_SESSION_ID },
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: { revokedAt: now, revokedReason: "PASSWORD_CHANGE" },
    });
  });
});
