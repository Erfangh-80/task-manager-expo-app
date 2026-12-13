import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

const { changePasswordMock } = vi.hoisted(() => ({
  changePasswordMock: vi.fn(),
}));

vi.mock("../../src/modules/auth/auth.service", () => ({
  DuplicateEmailError: class DuplicateEmailError extends Error {},
  authService: {
    getCurrentUser: vi.fn(),
    register: vi.fn(),
    login: vi.fn(),
    refresh: vi.fn(),
    logout: vi.fn(),
    changePassword: changePasswordMock,
  },
}));

import { errorHandler } from "../../src/middleware/error-handler";
import { signAccessToken } from "../../src/modules/auth/access-token";
import { authRouter } from "../../src/modules/auth/auth.routes";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const SESSION_ID = "22222222-2222-4222-8222-222222222222";
const app = express();
app.use(express.json());
app.use("/api/v1/auth", authRouter);
app.use(errorHandler);

const body = {
  currentPassword: "current password value",
  newPassword: "new password value",
};

function bearer(userId = USER_ID, sessionId = SESSION_ID): string {
  return `Bearer ${signAccessToken({ userId, sessionId })}`;
}

afterEach(() => {
  changePasswordMock.mockReset();
});

describe("POST /api/v1/auth/password/change", () => {
  it("requires authentication before changing a password", async () => {
    const response = await request(app).post("/api/v1/auth/password/change").send(body);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(changePasswordMock).not.toHaveBeenCalled();
  });

  it("rejects a malformed bearer token before calling the service", async () => {
    const response = await request(app)
      .post("/api/v1/auth/password/change")
      .set("Authorization", "Bearer not-a-valid-jwt")
      .send(body);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(changePasswordMock).not.toHaveBeenCalled();
  });

  it("returns 204 with no body and uses only token-derived identity", async () => {
    changePasswordMock.mockResolvedValue({ kind: "changed" });

    const response = await request(app)
      .post("/api/v1/auth/password/change")
      .set("Authorization", bearer())
      .send(body);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(changePasswordMock).toHaveBeenCalledWith(USER_ID, SESSION_ID, body);
  });

  it("returns the dedicated current-password error without echoing secrets", async () => {
    changePasswordMock.mockResolvedValue({ kind: "invalidCurrentPassword" });

    const response = await request(app)
      .post("/api/v1/auth/password/change")
      .set("Authorization", bearer())
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_CURRENT_PASSWORD");
    expect(JSON.stringify(response.body)).not.toContain(body.currentPassword);
    expect(JSON.stringify(response.body)).not.toContain(body.newPassword);
  });

  it.each([
    { name: "missing new password", input: { currentPassword: body.currentPassword } },
    {
      name: "client user id",
      input: { ...body, userId: "33333333-3333-4333-8333-333333333333" },
    },
    {
      name: "client session id",
      input: { ...body, sessionId: "44444444-4444-4444-8444-444444444444" },
    },
    {
      name: "unknown confirmation field",
      input: { ...body, confirmPassword: body.newPassword },
    },
    {
      name: "identical passwords",
      input: { currentPassword: body.currentPassword, newPassword: body.currentPassword },
    },
  ])("rejects $name before invoking password change", async ({ input }) => {
    const response = await request(app)
      .post("/api/v1/auth/password/change")
      .set("Authorization", bearer())
      .send(input);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(changePasswordMock).not.toHaveBeenCalled();
  });
});
