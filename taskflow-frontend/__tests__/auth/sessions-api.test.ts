import { createSessionsApi } from "../../src/features/auth/api/sessions-api";
import type { SessionListResponse } from "../../src/features/auth/types";

describe("session management API", () => {
  const session: SessionListResponse["items"][number] = {
    id: "22222222-2222-4222-8222-222222222222",
    isCurrent: true,
    status: "active",
    createdAt: "2026-12-10T10:00:00.000Z",
    lastSeenAt: "2026-12-11T10:00:00.000Z",
    expiresAt: "2027-01-10T10:00:00.000Z",
    revokedAt: null,
    revokedReason: null,
    device: { deviceId: null, label: "Phone", platform: "ios", appVersion: "1.0.0" },
  };

  function asAuthenticatedRequest(request: jest.Mock) {
    return request as unknown as <T>(path: string, init?: RequestInit) => Promise<T>;
  }

  it("lists the selected status/page through the authenticated request pipeline", async () => {
    const request = jest.fn().mockResolvedValue({ items: [session], nextCursor: "opaque-next" });
    const api = createSessionsApi(asAuthenticatedRequest(request));

    await expect(
      api.list({ status: "all", limit: 20, cursor: "opaque-cursor" }),
    ).resolves.toEqual({ items: [session], nextCursor: "opaque-next" });

    expect(request).toHaveBeenCalledWith(
      "/api/v1/sessions?status=all&limit=20&cursor=opaque-cursor",
      { method: "GET", signal: undefined },
    );
  });

  it("does not interpret or modify the opaque cursor", async () => {
    const request = jest.fn().mockResolvedValue({ items: [], nextCursor: null });
    const api = createSessionsApi(asAuthenticatedRequest(request));

    await api.list({ status: "active", limit: 50, cursor: "a%2Bb/opaque" });

    expect(request.mock.calls[0]?.[0]).toContain("cursor=a%252Bb%2Fopaque");
  });

  it("deletes one session using only its path identifier and no body", async () => {
    const request = jest.fn().mockResolvedValue(undefined);
    const api = createSessionsApi(asAuthenticatedRequest(request));

    await api.revoke(session.id);

    expect(request).toHaveBeenCalledWith(`/api/v1/sessions/${session.id}`, {
      method: "DELETE",
    });
  });

  it("requests revoke-all without sending owner or current-session identity", async () => {
    const request = jest.fn().mockResolvedValue({ revokedCount: 4 });
    const api = createSessionsApi(asAuthenticatedRequest(request));

    await expect(api.revokeAll()).resolves.toEqual({ revokedCount: 4 });
    expect(request).toHaveBeenCalledWith("/api/v1/sessions/revoke-all", {
      method: "POST",
    });
  });
});
