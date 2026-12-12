import express from "express";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../../src/app";
import { env } from "../../src/config/env";
import { errorHandler } from "../../src/middleware/error-handler";
import { notFoundHandler } from "../../src/middleware/not-found";
import { requireAuth } from "../../src/middleware/require-auth";
import { closeDatabase, createTestUser, resetDatabase } from "../helpers/test-db";

function createProtectedApp() {
  const app = express();
  app.use(express.json());
  app.get("/protected", requireAuth, (request, response) => {
    response.json({ auth: request.auth });
  });
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const apiApp = createApp();
const protectedApp = createProtectedApp();
const email = "user@example.com";
const password = "correct horse battery";

async function loginToken(): Promise<{ accessToken: string; sessionId: string }> {
  const response = await request(apiApp)
    .post("/api/v1/auth/login")
    .send({ email, password });

  expect(response.status).toBe(200);
  return {
    accessToken: response.body.accessToken,
    sessionId: response.body.session.id,
  };
}

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await closeDatabase();
});

describe("requireAuth", () => {
  it("attaches the subject and session id from a valid token", async () => {
    await createTestUser({ email });
    const { accessToken, sessionId } = await loginToken();

    const response = await request(protectedApp)
      .get("/protected")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.auth).toEqual({
      userId: expect.any(String),
      sessionId,
    });
  });

  it.each([
    ["missing header", undefined],
    ["wrong scheme", "Basic abc"],
    ["malformed token", "Bearer not-a-jwt"],
    ["wrong signature", "Bearer " + jwt.sign({ sid: "x" }, "wrong-secret-value-0123456789abcdef")],
  ])("rejects %s with UNAUTHORIZED", async (_label, header) => {
    const requestBuilder = request(protectedApp).get("/protected");
    if (header) {
      requestBuilder.set("Authorization", header);
    }

    const response = await requestBuilder;

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects an expired access token", async () => {
    const token = jwt.sign(
      {
        sid: "22222222-2222-4222-8222-222222222222",
      },
      env.AUTH_ACCESS_TOKEN_SECRET,
      {
        subject: "11111111-1111-4111-8111-111111111111",
        expiresIn: -1,
      },
    );

    const response = await request(protectedApp)
      .get("/protected")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });
});
