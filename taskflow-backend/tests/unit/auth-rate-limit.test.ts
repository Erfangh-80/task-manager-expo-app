import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";

import { resetAuthRateLimitBucketsForTests } from "../../src/middleware/auth-rate-limit";

vi.mock("../../src/middleware/require-auth", () => ({
  requireAuth: (
    request: { auth?: { userId: string; sessionId: string } },
    _response: unknown,
    next: () => void,
  ) => {
    request.auth = { userId: "user-1", sessionId: "session-1" };
    next();
  },
}));

vi.mock("../../src/modules/auth/auth.controller", () => ({
  currentUser: (_request: unknown, _response: unknown) => undefined,
  login: (_request: unknown, response: { status(code: number): { json(body: unknown): void } }) =>
    response.status(200).json({ authenticated: true }),
  register: (_request: unknown, response: { status(code: number): { json(body: unknown): void } }) =>
    response.status(201).json({ registered: true }),
  refresh: (_request: unknown, response: { status(code: number): { json(body: unknown): void } }) =>
    response.status(200).json({ refreshed: true }),
  logout: (_request: unknown, response: { status(code: number): { send(): void } }) =>
    response.status(204).send(),
  changePassword: (
    _request: unknown,
    response: { status(code: number): { send(): void } },
  ) => response.status(204).send(),
  requestPasswordReset: (
    _request: unknown,
    response: { status(code: number): { json(body: unknown): void } },
  ) => response.status(202).json({ accepted: true }),
  confirmPasswordReset: (
    _request: unknown,
    response: { status(code: number): { send(): void } },
  ) => response.status(204).send(),
}));

import { authRouter } from "../../src/modules/auth/auth.routes";

const app = express();
app.set("trust proxy", 1);
app.use(express.json());
app.use("/api/v1/auth", authRouter);

const publicRoutes = [
  { path: "/register", status: 201 },
  { path: "/login", status: 200 },
  { path: "/refresh", status: 200 },
  { path: "/password/reset/request", status: 202 },
  { path: "/password/reset/confirm", status: 204 },
] as const;

describe("public authentication rate limit", () => {
  it("gives an isolated test case a fresh bucket without changing the limit", async () => {
    const requestFromSameClient = () =>
      request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", "203.0.113.99")
        .send({ email: "same-account@example.com", password: "not relevant" });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await requestFromSameClient().expect(200);
    }
    await requestFromSameClient().expect(429);

    resetAuthRateLimitBucketsForTests();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await requestFromSameClient().expect(200);
    }
    await requestFromSameClient().expect(429);
  });

  it("refuses to clear rate-limit state outside the test environment", async () => {
    const requestFromSameClient = () =>
      request(app)
        .post("/api/v1/auth/login")
        .set("X-Forwarded-For", "203.0.113.98")
        .send({ email: "same-account@example.com", password: "not relevant" });

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await requestFromSameClient().expect(200);
    }

    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      expect(() => resetAuthRateLimitBucketsForTests()).toThrow(
        "Authentication rate-limit state can only be reset in tests.",
      );
    } finally {
      if (originalNodeEnv === undefined) {
        delete process.env.NODE_ENV;
      } else {
        process.env.NODE_ENV = originalNodeEnv;
      }
    }

    await requestFromSameClient().expect(429);
  });

  it("limits each public route by client IP and returns the 429 contract", async () => {
    for (const route of publicRoutes) {
      for (let attempt = 0; attempt < 10; attempt += 1) {
        const response = await request(app)
          .post(`/api/v1/auth${route.path}`)
          .set("X-Forwarded-For", "203.0.113.10")
          .send({ email: "same-account@example.com", password: "not relevant" });

        expect(response.status).toBe(route.status);
      }

      const limited = await request(app)
        .post(`/api/v1/auth${route.path}`)
        .set("X-Forwarded-For", "203.0.113.10")
        .send({ email: "same-account@example.com", password: "not relevant" });

      expect(limited.status).toBe(429);
      expect(limited.body).toEqual({
        error: {
          code: "TOO_MANY_REQUESTS",
          message: expect.any(String),
        },
      });
      expect(Number(limited.headers["retry-after"])).toBeGreaterThan(0);

      // The same account can still reach each route from a distinct client IP;
      // the limiter does not impose an account-level lockout.
      const independentClient = await request(app)
        .post(`/api/v1/auth${route.path}`)
        .set("X-Forwarded-For", "198.51.100.20")
        .send({ email: "same-account@example.com", password: "not relevant" });

      expect(independentClient.status).toBe(route.status);
    }
  });

  it("limits authenticated password-change requests per client IP", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app)
        .post("/api/v1/auth/password/change")
        .set("X-Forwarded-For", "203.0.113.77")
        .send({ currentPassword: "current value", newPassword: "new value" })
        .expect(204);
    }

    const limited = await request(app)
      .post("/api/v1/auth/password/change")
      .set("X-Forwarded-For", "203.0.113.77")
      .send({ currentPassword: "current value", newPassword: "new value" });

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
  });

  it("also limits authenticated logout requests per client IP", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app)
        .post("/api/v1/auth/logout")
        .set("X-Forwarded-For", "192.0.2.50")
        .expect(204);
    }

    const limited = await request(app)
      .post("/api/v1/auth/logout")
      .set("X-Forwarded-For", "192.0.2.50");

    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("TOO_MANY_REQUESTS");
  });
});
