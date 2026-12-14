import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthService } from "../../src/modules/auth/auth.service";

const service = {
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
};

import { errorHandler } from "../../src/middleware/error-handler";
import { createAuthRouter } from "../../src/modules/auth/auth.routes";

const app = express();
app.use(express.json());
app.use("/api/v1/auth", createAuthRouter(service as unknown as AuthService));
app.use(errorHandler);

const requestBody = { email: "user@example.com" };
const confirmBody = {
  token: "raw-reset-token-value",
  newPassword: "replacement password",
};

afterEach(() => {
  service.requestPasswordReset.mockReset();
  service.confirmPasswordReset.mockReset();
});

describe("password recovery HTTP contract", () => {
  it("returns the same generic 202 response for every valid reset request", async () => {
    service.requestPasswordReset.mockResolvedValue(undefined);

    const active = await request(app)
      .post("/api/v1/auth/password/reset/request")
      .send(requestBody);
    const unknown = await request(app)
      .post("/api/v1/auth/password/reset/request")
      .send({ email: "missing@example.com" });

    expect(active.status).toBe(202);
    expect(active.body).toEqual({
      message: "If an account exists for that email address, a reset link will be sent.",
    });
    expect(unknown.status).toBe(active.status);
    expect(unknown.body).toEqual(active.body);
    expect(service.requestPasswordReset).toHaveBeenNthCalledWith(1, requestBody);
    expect(service.requestPasswordReset).toHaveBeenNthCalledWith(2, {
      email: "missing@example.com",
    });
  });

  it("returns the generic 202 without waiting for background account processing", async () => {
    service.requestPasswordReset.mockReturnValue(new Promise<void>(() => undefined));

    const response = await request(app)
      .post("/api/v1/auth/password/reset/request")
      .send(requestBody);

    expect(response.status).toBe(202);
    expect(response.body).toEqual({
      message: "If an account exists for that email address, a reset link will be sent.",
    });
    expect(service.requestPasswordReset).toHaveBeenCalledWith(requestBody);
  });

  it("keeps request and confirmation endpoints public", async () => {
    service.requestPasswordReset.mockResolvedValue(undefined);
    service.confirmPasswordReset.mockResolvedValue({ kind: "reset" });

    await request(app)
      .post("/api/v1/auth/password/reset/request")
      .send(requestBody)
      .expect(202);
    await request(app)
      .post("/api/v1/auth/password/reset/confirm")
      .send(confirmBody)
      .expect(204);
  });

  it("rejects malformed request bodies with validation errors before service work", async () => {
    const response = await request(app)
      .post("/api/v1/auth/password/reset/request")
      .send({ email: "not-an-email" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(service.requestPasswordReset).not.toHaveBeenCalled();
  });

  it("returns an empty 204 after a valid confirmation", async () => {
    service.confirmPasswordReset.mockResolvedValue({ kind: "reset" });

    const response = await request(app)
      .post("/api/v1/auth/password/reset/confirm")
      .send(confirmBody);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(service.confirmPasswordReset).toHaveBeenCalledWith(confirmBody);
  });

  it("uses one generic error for unknown, expired, used, or invalidated tokens", async () => {
    service.confirmPasswordReset.mockResolvedValue({ kind: "invalidToken" });

    const response = await request(app)
      .post("/api/v1/auth/password/reset/confirm")
      .send(confirmBody);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("INVALID_PASSWORD_RESET_TOKEN");
    expect(JSON.stringify(response.body)).not.toContain(confirmBody.token);
    expect(JSON.stringify(response.body)).not.toContain(confirmBody.newPassword);
  });

  it.each([
    { name: "missing email", path: "/request", body: {} },
    {
      name: "unknown request field",
      path: "/request",
      body: { ...requestBody, userId: "untrusted" },
    },
    {
      name: "missing new password",
      path: "/confirm",
      body: { token: confirmBody.token },
    },
    {
      name: "short new password",
      path: "/confirm",
      body: { token: confirmBody.token, newPassword: "short" },
    },
    {
      name: "unknown confirmation field",
      path: "/confirm",
      body: { ...confirmBody, userId: "untrusted" },
    },
    {
      name: "empty token",
      path: "/confirm",
      body: { ...confirmBody, token: "" },
    },
  ])("rejects $name before calling the service", async ({ path, body }) => {
    const suffix = path === "/request" ? "/request" : "/confirm";
    const response = await request(app)
      .post(`/api/v1/auth/password/reset${suffix}`)
      .send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(service.requestPasswordReset).not.toHaveBeenCalled();
    expect(service.confirmPasswordReset).not.toHaveBeenCalled();
  });
});
