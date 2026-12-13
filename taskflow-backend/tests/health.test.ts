import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { pingDatabaseMock } = vi.hoisted(() => ({
  pingDatabaseMock: vi.fn(),
}));

vi.mock("../src/db/prisma", () => ({
  pingDatabase: pingDatabaseMock,
}));

// The health tests exercise health and not-found behavior. Keep unrelated
// feature routers inert so this suite does not require the generated Prisma
// client just to import the full application tree.
vi.mock("../src/modules/auth/auth.routes", () => ({
  authRouter: (_request: unknown, _response: unknown, next: () => void) => next(),
}));
vi.mock("../src/modules/categories/categories.routes", () => ({
  categoriesRouter: (_request: unknown, _response: unknown, next: () => void) =>
    next(),
}));
vi.mock("../src/modules/tasks/tasks.routes", () => ({
  tasksRouter: (_request: unknown, _response: unknown, next: () => void) => next(),
}));
vi.mock("../src/modules/dashboard/dashboard.routes", () => ({
  dashboardRouter: (_request: unknown, _response: unknown, next: () => void) =>
    next(),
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
