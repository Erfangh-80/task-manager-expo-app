import { HttpError } from "../../shared/http-error";
import {
  decodeSessionCursor,
  encodeSessionCursor,
} from "./sessions.cursor";
import { sessionsRepository } from "./sessions.repository";
import type {
  RevokeAllSessionsRecordInput,
  RevokeSessionRecordInput,
} from "./sessions.repository";
import type {
  SessionDto,
  SessionListQuery,
  SessionListResponse,
  SessionMutationReason,
  SessionRecord,
  SessionStatusFilter,
} from "./sessions.types";

export interface SessionRepository {
  listSessions(input: {
    userId: string;
    status: SessionStatusFilter;
    limit: number;
    cursor: { id: string; lastSeenAt: string } | null;
    now: Date;
  }): Promise<SessionRecord[]>;
  revokeSession(input: RevokeSessionRecordInput): Promise<boolean>;
  revokeAllSessions(input: RevokeAllSessionsRecordInput): Promise<number>;
}

export type SessionsRepository = SessionRepository;

export interface SessionsService {
  listSessions(
    userId: string,
    currentSessionId: string,
    query: SessionListQuery,
  ): Promise<SessionListResponse>;
  revokeSession(
    userId: string,
    currentSessionId: string,
    targetSessionId: string,
  ): Promise<{ kind: "revoked" | "notFound"; isCurrent: boolean }>;
  revokeAllSessions(
    userId: string,
    currentSessionId: string,
  ): Promise<{ revokedCount: number }>;
}

function normalizeRevokedReason(
  value: SessionRecord["revokedReason"],
): SessionDto["revokedReason"] {
  return value;
}

function normalizePlatform(
  value: string | null,
): SessionDto["device"]["platform"] {
  if (value === "ios" || value === "android" || value === "unknown") {
    return value;
  }

  return null;
}

function toSessionDto(
  session: SessionRecord,
  currentSessionId: string,
  now: Date,
): SessionDto {
  const status = session.revokedAt
    ? "revoked"
    : session.expiresAt.getTime() <= now.getTime()
      ? "expired"
      : "active";

  return {
    id: session.id,
    isCurrent: session.id === currentSessionId,
    status,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    revokedAt: session.revokedAt?.toISOString() ?? null,
    revokedReason: normalizeRevokedReason(session.revokedReason),
    device: {
      deviceId: session.deviceId,
      label: session.deviceLabel,
      platform: normalizePlatform(session.platform),
      appVersion: session.appVersion,
    },
  };
}

export function createSessionsService(dependencies: {
  repository?: SessionRepository;
  now?: () => Date;
} = {}): SessionsService {
  const repository = dependencies.repository ?? sessionsRepository;
  const now = dependencies.now ?? (() => new Date());

  return {
    async listSessions(userId, currentSessionId, query) {
      const decodedCursor = query.cursor
        ? decodeSessionCursor(query.cursor)
        : null;

      if (query.cursor && !decodedCursor) {
        throw new HttpError(400, "Session cursor is invalid", "VALIDATION_ERROR");
      }

      const pageLimit = Math.min(query.limit, 50);
      const nowAtRequest = now();
      const rows = await repository.listSessions({
        userId,
        status: query.status,
        limit: pageLimit,
        cursor: decodedCursor,
        now: nowAtRequest,
      });
      const hasMore = rows.length > pageLimit;
      const page = rows.slice(0, pageLimit);
      const last = page.at(-1);

      return {
        items: page.map((session) =>
          toSessionDto(session, currentSessionId, nowAtRequest),
        ),
        nextCursor:
          hasMore && last
            ? encodeSessionCursor({
                id: last.id,
                lastSeenAt: last.lastSeenAt.toISOString(),
              })
            : null,
      };
    },

    async revokeSession(userId, currentSessionId, targetSessionId) {
      const isCurrent = targetSessionId === currentSessionId;
      const reason: SessionMutationReason = isCurrent ? "LOGOUT" : "REVOKE";
      const found = await repository.revokeSession({
        userId,
        sessionId: targetSessionId,
        reason,
        now: now(),
      });

      return found
        ? { kind: "revoked", isCurrent }
        : { kind: "notFound", isCurrent };
    },

    async revokeAllSessions(userId, currentSessionId) {
      const revokedCount = await repository.revokeAllSessions({
        userId,
        currentSessionId,
        now: now(),
      });

      return { revokedCount };
    },
  };
}

export const sessionsService = createSessionsService();
