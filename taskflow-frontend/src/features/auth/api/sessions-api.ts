import type {
  SessionListQuery,
  SessionListResponse,
} from "../types";

export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export interface SessionsApi {
  list(query: SessionListQuery, signal?: AbortSignal): Promise<SessionListResponse>;
  revoke(sessionId: string): Promise<void>;
  revokeAll(): Promise<{ revokedCount: number }>;
}

export function createSessionsApi(
  requestWithAuth: AuthenticatedRequest,
): SessionsApi {
  return {
    list(query, signal) {
      const search = new URLSearchParams({
        status: query.status,
        limit: String(query.limit),
      });

      if (query.cursor !== undefined) {
        search.set("cursor", query.cursor);
      }

      return requestWithAuth<SessionListResponse>(
        `/api/v1/sessions?${search.toString()}`,
        { method: "GET", signal },
      );
    },

    revoke(sessionId) {
      return requestWithAuth<void>(
        `/api/v1/sessions/${encodeURIComponent(sessionId)}`,
        { method: "DELETE" },
      );
    },

    revokeAll() {
      return requestWithAuth<{ revokedCount: number }>(
        "/api/v1/sessions/revoke-all",
        { method: "POST" },
      );
    },
  };
}
