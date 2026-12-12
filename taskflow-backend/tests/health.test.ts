import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pingDatabaseMock } = vi.hoisted(() => ({
  pingDatabaseMock: vi.fn(),
}));

vi.mock("../src/db/prisma", () => ({
  pingDatabase: pingDatabaseMock,
}));

import { createApp } from "../src/app";

describe("GET /health", () => {
  it("reports service health without touching the database", async () => {
    const response = await request(createApp()).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "ok",
      service: "taskflow-backend",
    });
  });
});

describe("GET /health/db", () => {
  beforeEach(() => {
    pingDatabaseMock.mockReset();
  });

  it("returns 200 when PostgreSQL is reachable", async () => {
    pingDatabaseMock.mockResolvedValue(undefined);

    const response = await request(createApp()).get("/health/db");

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "ok", database: "up" });
  });

  it("returns 503 when PostgreSQL is unreachable", async () => {
    pingDatabaseMock.mockRejectedValue(new Error("connection refused"));

    const response = await request(createApp()).get("/health/db");

    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({ status: "degraded", database: "down" });
  });
});

describe("unknown routes", () => {
  it("returns a JSON 404 response", async () => {
    const response = await request(createApp()).get("/does-not-exist");

    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({
      error: { code: "NOT_FOUND" },
    });
  });
});
