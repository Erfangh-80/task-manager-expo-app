import { prisma } from "../../db/prisma";
import type {
  Prisma,
  RefreshTokenRevokedReason,
} from "../../generated/prisma/client";
import {
  lockAuthOperation,
  lockUserSessions,
} from "../auth/auth.repository";
import type {
  SessionCursor,
  SessionMutationReason,
  SessionRecord,
  SessionStatusFilter,
} from "./sessions.types";

export interface ListSessionsRecordInput {
  userId: string;
  status: SessionStatusFilter;
  limit: number;
  cursor: SessionCursor | null;
  now: Date;
}

export interface RevokeSessionRecordInput {
  userId: string;
  sessionId: string;
  reason: SessionMutationReason;
  now: Date;
}

export interface RevokeAllSessionsRecordInput {
  userId: string;
  currentSessionId: string;
  now: Date;
}

const SESSION_LIST_SELECT = {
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
} satisfies Prisma.UserSessionSelect;

export async function listSessions(
  input: ListSessionsRecordInput,
): Promise<SessionRecord[]> {
  const where: Prisma.UserSessionWhereInput = {
    userId: input.userId,
    ...(input.status === "active"
      ? { revokedAt: null, expiresAt: { gt: input.now } }
      : input.status === "revoked"
        ? { revokedAt: { not: null } }
        : {}),
    ...(input.cursor
      ? {
          AND: [
            {
              OR: [
                { lastSeenAt: { lt: new Date(input.cursor.lastSeenAt) } },
                {
                  lastSeenAt: new Date(input.cursor.lastSeenAt),
                  id: { lt: input.cursor.id },
                },
              ],
            },
          ],
        }
      : {}),
  };

  return prisma.userSession.findMany({
    where,
    orderBy: [{ lastSeenAt: "desc" }, { id: "desc" }],
    take: input.limit + 1,
    select: SESSION_LIST_SELECT,
  });
}

export async function revokeSession(
  input: RevokeSessionRecordInput,
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        user_id: string;
        revoked_at: Date | null;
        revoked_reason: string | null;
      }>
    >`
      SELECT id, user_id, revoked_at, revoked_reason
      FROM user_sessions
      WHERE id = ${input.sessionId}::uuid
        AND user_id = ${input.userId}::uuid
      FOR UPDATE
    `;
    const target = rows[0];

    if (!target) {
      return false;
    }

    // A repeat request must not overwrite the original session reason. If an
    // older or partial operation left refresh capability behind, still revoke
    // it with the session's original reason when possible.
    const tokenReason = (
      target.revoked_at
        ? (target.revoked_reason ?? input.reason)
        : input.reason
    ) as RefreshTokenRevokedReason;

    if (!target.revoked_at) {
      const sessionUpdate = await tx.userSession.updateMany({
        where: {
          id: input.sessionId,
          userId: input.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: input.now,
          revokedReason: input.reason,
        },
      });

      if (sessionUpdate.count !== 1) {
        return false;
      }
    }

    await tx.refreshToken.updateMany({
      where: {
        sessionId: input.sessionId,
        userId: input.userId,
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: {
        revokedAt: input.now,
        revokedReason: tokenReason,
      },
    });

    return true;
  });
}

export async function revokeAllSessions(
  input: RevokeAllSessionsRecordInput,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await lockAuthOperation(tx, input.userId);
    const sessions = await lockUserSessions(tx, input.userId);
    const activeOtherSessionIds = sessions
      .filter(
        (session) =>
          session.id !== input.currentSessionId &&
          session.revokedAt === null &&
          session.expiresAt.getTime() > input.now.getTime(),
      )
      .map((session) => session.id);

    if (activeOtherSessionIds.length === 0) {
      return 0;
    }

    const revokedAt = input.now;
    const updatedSessions = await tx.userSession.updateMany({
      where: {
        userId: input.userId,
        id: { in: activeOtherSessionIds },
        revokedAt: null,
        expiresAt: { gt: input.now },
      },
      data: {
        revokedAt,
        revokedReason: "REVOKE_ALL",
      },
    });

    if (updatedSessions.count === 0) {
      return 0;
    }

    await tx.refreshToken.updateMany({
      where: {
        userId: input.userId,
        sessionId: { in: activeOtherSessionIds },
        revokedAt: null,
        usedAt: null,
        replacedByTokenId: null,
      },
      data: {
        revokedAt,
        revokedReason: "REVOKE_ALL",
      },
    });

    return updatedSessions.count;
  });
}

export const sessionsRepository = {
  listSessions,
  revokeSession,
  revokeAllSessions,
};
