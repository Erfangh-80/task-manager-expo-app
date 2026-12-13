import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const { serviceMock } = vi.hoisted(() => ({
  serviceMock: {
    listSessions: vi.fn(),
    revokeSession: vi.fn(),
    revokeAllSessions: vi.fn(),
  },
}));

vi.mock("../../src/modules/sessions/sessions.service", () => ({
  sessionsService: serviceMock,
}));

import { env } from "../../src/config/env";
import { errorHandler } from "../../src/middleware/error-handler";
import { signAccessToken } from "../../src/modules/auth/access-token";
import { sessionsRouter } from "../../src/modules/sessions/sessions.routes";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "66666666-6666-4666-8666-666666666666";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const TARGET_SESSION_ID = "33333333-3333-4333-8333-333333333333";
const app = express();
app.use(express.json());
app.use("/api/v1", sessionsRouter);
app.get("/api/v1/unrelated", (_request, response) => {
  response.status(204).send();
});
app.use(errorHandler);

function bearer(userId = USER_ID, sessionId = SESSION_ID): string {
  return `Bearer ${signAccessToken({ userId, sessionId })}`;
}

function expiredBearer(): string {
  const token = jwt.sign({ sid: SESSION_ID }, env.AUTH_ACCESS_TOKEN_SECRET, {
    algorithm: "HS256",
    subject: USER_ID,
    expiresIn: -1,
  });
  return `Bearer ${token}`;
}

afterEach(() => {
  Object.values(serviceMock).forEach((mock) => mock.mockReset());
});

describe("session management HTTP contract", () => {
  it("does not apply session authentication to unrelated API paths", async () => {
    const response = await request(app).get("/api/v1/unrelated");

    expect(response.status).toBe(204);
  });

  it("requires authentication before listing sessions", async () => {
    const response = await request(app).get("/api/v1/sessions");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(serviceMock.listSessions).not.toHaveBeenCalled();
  });

  it("uses verified owner/current-session claims and applies documented query defaults/cap", async () => {
    serviceMock.listSessions.mockResolvedValue({ items: [], nextCursor: null });

    const response = await request(app)
      .get("/api/v1/sessions")
      .query({ status: "all", limit: "500", cursor: "opaque-cursor" })
      .set("Authorization", bearer());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], nextCursor: null });
    expect(serviceMock.listSessions).toHaveBeenCalledWith(USER_ID, SESSION_ID, {
      status: "all",
      limit: 50,
      cursor: "opaque-cursor",
    });
  });

  it("defaults the status and page size", async () => {
    serviceMock.listSessions.mockResolvedValue({ items: [], nextCursor: null });

    const response = await request(app)
      .get("/api/v1/sessions")
      .set("Authorization", bearer());

    expect(response.status).toBe(200);
    expect(serviceMock.listSessions).toHaveBeenCalledWith(USER_ID, SESSION_ID, {
      status: "active",
      limit: 20,
      cursor: undefined,
    });
  });

  it.each([
    { query: { status: "disabled" }, label: "unknown status" },
    { query: { limit: "0" }, label: "non-positive page size" },
    { query: { limit: "2.5" }, label: "non-integer page size" },
  ])("rejects $label before listing", async ({ query }) => {
    const response = await request(app)
      .get("/api/v1/sessions")
      .query(query)
      .set("Authorization", bearer());

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(serviceMock.listSessions).not.toHaveBeenCalled();
  });

  it("requires authentication before revoking a session", async () => {
    const response = await request(app).delete(`/api/v1/sessions/${TARGET_SESSION_ID}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(serviceMock.revokeSession).not.toHaveBeenCalled();
  });

  it("rejects a malformed target UUID before calling the revoke service", async () => {
    const response = await request(app)
      .delete("/api/v1/sessions/not-a-uuid")
      .set("Authorization", bearer());

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(serviceMock.revokeSession).not.toHaveBeenCalled();
  });

  it("returns 204 with no body for an owned session and derives identity from the bearer token", async () => {
    serviceMock.revokeSession.mockResolvedValue({ kind: "revoked", isCurrent: false });

    const response = await request(app)
      .delete(`/api/v1/sessions/${TARGET_SESSION_ID}`)
      .set("Authorization", bearer(OTHER_USER_ID, SESSION_ID));

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(serviceMock.revokeSession).toHaveBeenCalledWith(
      OTHER_USER_ID,
      SESSION_ID,
      TARGET_SESSION_ID,
    );
  });

  it("returns 204 when the verified current session is deleted", async () => {
    serviceMock.revokeSession.mockResolvedValue({ kind: "revoked", isCurrent: true });

    const response = await request(app)
      .delete(`/api/v1/sessions/${SESSION_ID}`)
      .set("Authorization", bearer(USER_ID, SESSION_ID));

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(serviceMock.revokeSession).toHaveBeenCalledWith(
      USER_ID,
      SESSION_ID,
      SESSION_ID,
    );
  });

  it("maps missing and foreign targets to the same 404 response", async () => {
    serviceMock.revokeSession.mockResolvedValue({ kind: "notFound", isCurrent: false });

    const response = await request(app)
      .delete(`/api/v1/sessions/${TARGET_SESSION_ID}`)
      .set("Authorization", bearer());

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe("NOT_FOUND");
    expect(JSON.stringify(response.body)).not.toContain(TARGET_SESSION_ID);
  });

  it("returns the documented count from revoke-all and excludes client owner fields", async () => {
    serviceMock.revokeAllSessions.mockResolvedValue({ revokedCount: 2 });

    const response = await request(app)
      .post("/api/v1/sessions/revoke-all")
      .set("Authorization", bearer());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ revokedCount: 2 });
    expect(serviceMock.revokeAllSessions).toHaveBeenCalledWith(USER_ID, SESSION_ID);
  });

  it("rejects malformed and expired tokens on every endpoint without a mutation", async () => {
    for (const authorization of ["Bearer invalid-token", expiredBearer()]) {
      const responses = await Promise.all([
        request(app).get("/api/v1/sessions").set("Authorization", authorization),
        request(app)
          .delete(`/api/v1/sessions/${TARGET_SESSION_ID}`)
          .set("Authorization", authorization),
        request(app)
          .post("/api/v1/sessions/revoke-all")
          .set("Authorization", authorization),
      ]);

      for (const response of responses) {
        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe("UNAUTHORIZED");
      }
    }

    expect(serviceMock.listSessions).not.toHaveBeenCalled();
    expect(serviceMock.revokeSession).not.toHaveBeenCalled();
    expect(serviceMock.revokeAllSessions).not.toHaveBeenCalled();
  });

  it("uses a generic error envelope for unexpected service failures", async () => {
    serviceMock.listSessions.mockRejectedValue(new Error("private database details"));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);

    try {
      const response = await request(app)
        .get("/api/v1/sessions")
        .set("Authorization", bearer());

      expect(response.status).toBe(500);
      expect(response.body).toEqual({
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Internal server error",
        },
      });
      expect(JSON.stringify(response.body)).not.toContain("private database details");
    } finally {
      errorLog.mockRestore();
    }
  });

  it("rejects unauthenticated revoke-all without a mutation", async () => {
    const response = await request(app).post("/api/v1/sessions/revoke-all");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(serviceMock.revokeAllSessions).not.toHaveBeenCalled();
  });
});
