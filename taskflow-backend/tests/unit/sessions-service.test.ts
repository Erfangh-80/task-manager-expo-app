import { describe, expect, it, vi } from "vitest";

import { createSessionsService } from "../../src/modules/sessions/sessions.service";
import type { SessionsRepository } from "../../src/modules/sessions/sessions.service";
import type { SessionRecord } from "../../src/modules/sessions/sessions.types";

const { defaultRepositoryMock } = vi.hoisted(() => ({
  defaultRepositoryMock: {
    listSessions: vi.fn(),
    revokeSession: vi.fn(),
    revokeAllSessions: vi.fn(),
  },
}));

vi.mock("../../src/modules/sessions/sessions.repository", () => ({
  sessionsRepository: defaultRepositoryMock,
}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const CURRENT_SESSION_ID = "22222222-2222-4222-8222-222222222222";
const FIRST_SESSION_ID = "33333333-3333-4333-8333-333333333333";
const SECOND_SESSION_ID = "44444444-4444-4444-8444-444444444444";
const THIRD_SESSION_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-12-12T12:00:00.000Z");

function sessionRecord(
  overrides: Partial<SessionRecord> & Pick<SessionRecord, "id">,
): SessionRecord {
  const { id, ...rest } = overrides;

  return {
    id,
    createdAt: new Date("2026-12-10T10:00:00.000Z"),
    lastSeenAt: new Date("2026-12-11T10:00:00.000Z"),
    expiresAt: new Date("2027-01-10T10:00:00.000Z"),
    revokedAt: null,
    revokedReason: null,
    deviceId: null,
    deviceLabel: null,
    platform: null,
    appVersion: null,
    ...rest,
  };
}

function repository(): SessionsRepository & {
  listSessions: ReturnType<typeof vi.fn>;
  revokeSession: ReturnType<typeof vi.fn>;
  revokeAllSessions: ReturnType<typeof vi.fn>;
} {
  return {
    listSessions: vi.fn(),
    revokeSession: vi.fn(),
    revokeAllSessions: vi.fn(),
  } as unknown as SessionsRepository & {
    listSessions: ReturnType<typeof vi.fn>;
    revokeSession: ReturnType<typeof vi.fn>;
    revokeAllSessions: ReturnType<typeof vi.fn>;
  };
}

describe("session management service", () => {
  it("maps only approved session fields, identifies the current session, and derives status", async () => {
    const repo = repository();
    repo.listSessions.mockResolvedValue([
      sessionRecord({
        id: FIRST_SESSION_ID,
        platform: "android",
        deviceLabel: "Personal phone",
        deviceId: "device-1",
        appVersion: "1.2.3",
      }),
      sessionRecord({
        id: CURRENT_SESSION_ID,
        expiresAt: new Date("2026-12-12T11:00:00.000Z"),
      }),
      sessionRecord({
        id: THIRD_SESSION_ID,
        revokedAt: new Date("2026-12-12T09:00:00.000Z"),
        revokedReason: "PASSWORD_CHANGE",
      }),
    ]);
    const service = createSessionsService({ repository: repo, now: () => NOW });

    const result = await service.listSessions(USER_ID, CURRENT_SESSION_ID, {
      status: "all",
      limit: 20,
    });

    expect(result.items).toEqual([
      {
        id: FIRST_SESSION_ID,
        isCurrent: false,
        status: "active",
        createdAt: "2026-12-10T10:00:00.000Z",
        lastSeenAt: "2026-12-11T10:00:00.000Z",
        expiresAt: "2027-01-10T10:00:00.000Z",
        revokedAt: null,
        revokedReason: null,
        device: {
          deviceId: "device-1",
          label: "Personal phone",
          platform: "android",
          appVersion: "1.2.3",
        },
      },
      expect.objectContaining({
        id: CURRENT_SESSION_ID,
        isCurrent: true,
        status: "expired",
        revokedAt: null,
        revokedReason: null,
      }),
      expect.objectContaining({
        id: THIRD_SESSION_ID,
        isCurrent: false,
        status: "revoked",
        revokedReason: "PASSWORD_CHANGE",
      }),
    ]);
    expect(result).not.toHaveProperty("userId");
    expect(JSON.stringify(result)).not.toMatch(/ip(Address|_first|_last)|userAgent|refreshToken|tokenHash/i);
    expect(result.nextCursor).toBeNull();
    expect(repo.listSessions).toHaveBeenCalledWith({
      userId: USER_ID,
      status: "all",
      limit: 20,
      cursor: null,
      now: NOW,
    });

    const revokedCurrentResult = await service.listSessions(USER_ID, THIRD_SESSION_ID, {
      status: "all",
      limit: 20,
    });
    expect(revokedCurrentResult.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: THIRD_SESSION_ID,
          isCurrent: true,
          status: "revoked",
        }),
      ]),
    );
  });

  it("returns an opaque next cursor and decodes it for the next repository page", async () => {
    const repo = repository();
    const rows = [
      sessionRecord({ id: FIRST_SESSION_ID }),
      sessionRecord({
        id: SECOND_SESSION_ID,
        lastSeenAt: new Date("2026-12-10T10:00:00.000Z"),
      }),
      sessionRecord({
        id: THIRD_SESSION_ID,
        lastSeenAt: new Date("2026-12-09T10:00:00.000Z"),
      }),
    ];
    repo.listSessions.mockResolvedValueOnce(rows).mockResolvedValueOnce([]);
    const service = createSessionsService({ repository: repo, now: () => NOW });

    const firstPage = await service.listSessions(USER_ID, CURRENT_SESSION_ID, {
      status: "active",
      limit: 2,
    });

    expect(firstPage.items).toHaveLength(2);
    expect(firstPage.nextCursor).toEqual(expect.any(String));
    expect(firstPage.nextCursor).not.toContain(SECOND_SESSION_ID);

    await service.listSessions(USER_ID, CURRENT_SESSION_ID, {
      status: "active",
      limit: 2,
      cursor: firstPage.nextCursor ?? undefined,
    });

    expect(repo.listSessions).toHaveBeenLastCalledWith({
      userId: USER_ID,
      status: "active",
      limit: 2,
      cursor: {
        id: SECOND_SESSION_ID,
        lastSeenAt: "2026-12-10T10:00:00.000Z",
      },
      now: NOW,
    });
  });

  it("rejects a malformed cursor as a validation error before querying", async () => {
    const repo = repository();
    const service = createSessionsService({ repository: repo, now: () => NOW });

    await expect(
      service.listSessions(USER_ID, CURRENT_SESSION_ID, {
        status: "active",
        limit: 20,
        cursor: "not-a-session-cursor",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
    });
    expect(repo.listSessions).not.toHaveBeenCalled();
  });

  it("uses LOGOUT for the current session and REVOKE for another owned session", async () => {
    const repo = repository();
    repo.revokeSession.mockResolvedValue(true);
    const service = createSessionsService({ repository: repo, now: () => NOW });

    await expect(
      service.revokeSession(USER_ID, CURRENT_SESSION_ID, CURRENT_SESSION_ID),
    ).resolves.toEqual({ kind: "revoked", isCurrent: true });
    await expect(
      service.revokeSession(USER_ID, CURRENT_SESSION_ID, FIRST_SESSION_ID),
    ).resolves.toEqual({ kind: "revoked", isCurrent: false });

    expect(repo.revokeSession).toHaveBeenNthCalledWith(1, {
      userId: USER_ID,
      sessionId: CURRENT_SESSION_ID,
      reason: "LOGOUT",
      now: NOW,
    });
    expect(repo.revokeSession).toHaveBeenNthCalledWith(2, {
      userId: USER_ID,
      sessionId: FIRST_SESSION_ID,
      reason: "REVOKE",
      now: NOW,
    });
  });

  it("does not disclose a missing or non-owned target through its outcome", async () => {
    const repo = repository();
    repo.revokeSession.mockResolvedValue(false);
    const service = createSessionsService({ repository: repo, now: () => NOW });

    await expect(
      service.revokeSession(USER_ID, CURRENT_SESSION_ID, FIRST_SESSION_ID),
    ).resolves.toEqual({ kind: "notFound", isCurrent: false });
    expect(repo.revokeSession).toHaveBeenCalledWith({
      userId: USER_ID,
      sessionId: FIRST_SESSION_ID,
      reason: "REVOKE",
      now: NOW,
    });
  });

  it("returns the repository count of sessions transitioned by revoke-all", async () => {
    const repo = repository();
    repo.revokeAllSessions.mockResolvedValue(3);
    const service = createSessionsService({ repository: repo, now: () => NOW });

    await expect(
      service.revokeAllSessions(USER_ID, CURRENT_SESSION_ID),
    ).resolves.toEqual({ revokedCount: 3 });
    expect(repo.revokeAllSessions).toHaveBeenCalledWith({
      userId: USER_ID,
      currentSessionId: CURRENT_SESSION_ID,
      now: NOW,
    });
  });
});
