import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getCurrentUserMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
}));

vi.mock("../../src/modules/auth/auth.service", () => {
  class DuplicateEmailError extends Error {}

  return {
    DuplicateEmailError,
    authService: {
      getCurrentUser: getCurrentUserMock,
      register: vi.fn(),
      login: vi.fn(),
      refresh: vi.fn(),
      logout: vi.fn(),
    },
  };
});

import { errorHandler } from "../../src/middleware/error-handler";
import { signAccessToken } from "../../src/modules/auth/access-token";
import { authRouter } from "../../src/modules/auth/auth.routes";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const app = express();
app.use(express.json());
app.use("/api/v1/auth", authRouter);
app.use(errorHandler);

afterEach(() => {
  getCurrentUserMock.mockReset();
});

describe("GET /api/v1/auth/me", () => {
  it("returns the authenticated user's existing UserDto shape", async () => {
    const createdAt = new Date("2026-12-01T10:00:00.000Z");
    const updatedAt = new Date("2026-12-02T10:00:00.000Z");
    getCurrentUserMock.mockResolvedValue({
      id: USER_ID,
      email: "noor@example.com",
      displayName: "Noor Example",
      timezone: "Europe/Amsterdam",
      isActive: true,
      createdAt,
      updatedAt,
      passwordHash: "not-returned",
    });
    const accessToken = signAccessToken({ userId: USER_ID, sessionId: SESSION_ID });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      user: {
        id: USER_ID,
        email: "noor@example.com",
        displayName: "Noor Example",
        timezone: "Europe/Amsterdam",
        isActive: true,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
      },
    });
    expect(getCurrentUserMock).toHaveBeenCalledWith(USER_ID);
  });

  it("rejects missing authentication and does not look up a user", async () => {
    const response = await request(app).get("/api/v1/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(getCurrentUserMock).not.toHaveBeenCalled();
  });

  it("returns unauthorized when the token identity no longer exists", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    const accessToken = signAccessToken({ userId: USER_ID, sessionId: SESSION_ID });

    const response = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});
