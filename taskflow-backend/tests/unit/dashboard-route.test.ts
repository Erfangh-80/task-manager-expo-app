import type { RequestHandler } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { noopHandler, prismaMock } = vi.hoisted(() => ({
  noopHandler: vi.fn(
    (_request: unknown, _response: unknown, next: () => void) => next(),
  ),
  prismaMock: {
    user: { findUnique: vi.fn() },
    task: { count: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
  },
}));

vi.mock("../../src/db/prisma", () => ({ prisma: prismaMock }));
vi.mock("../../src/modules/health/health.routes", () => ({
  healthRouter: noopHandler as unknown as RequestHandler,
}));
vi.mock("../../src/modules/auth/auth.routes", () => ({
  authRouter: noopHandler as unknown as RequestHandler,
}));
vi.mock("../../src/modules/categories/categories.routes", () => ({
  categoriesRouter: noopHandler as unknown as RequestHandler,
}));
vi.mock("../../src/modules/tasks/tasks.routes", () => ({
  tasksRouter: noopHandler as unknown as RequestHandler,
}));

import { createApp } from "../../src/app";
import { signAccessToken } from "../../src/modules/auth/access-token";
import { dateOnlyToUtcDate } from "../../src/modules/tasks/task-dates";

const app = createApp();
const ownerId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const sessionId = "33333333-3333-4333-8333-333333333333";

function authHeader(userId: string): string {
  return `Bearer ${signAccessToken({ userId, sessionId })}`;
}

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GET /api/v1/dashboard/summary", () => {
  it("requires a valid access token", async () => {
    const response = await request(app).get("/api/v1/dashboard/summary");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(prismaMock.user.findUnique).not.toHaveBeenCalled();
    expect(prismaMock.task.groupBy).not.toHaveBeenCalled();
  });

  it("returns the authenticated owner's active summary using the stored timezone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    prismaMock.user.findUnique.mockResolvedValue({ timezone: "America/New_York" });
    prismaMock.task.groupBy.mockResolvedValue([
      { status: "TODO", _count: { _all: 3 } },
      { status: "IN_PROGRESS", _count: { _all: 2 } },
      { status: "DONE", _count: { _all: 4 } },
    ]);
    prismaMock.task.count.mockImplementation(({ where }) =>
      where.dueDate.equals ? 2 : 1,
    );
    prismaMock.task.findMany.mockResolvedValue([
      {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        title: "Prepare report",
        description: null,
        status: "TODO",
        priority: "URGENT",
        completedAt: null,
        dueDate: dateOnlyToUtcDate("2026-12-11"),
        createdAt: new Date("2026-12-01T10:00:00.000Z"),
        updatedAt: new Date("2026-12-02T10:00:00.000Z"),
        deletedAt: null,
        taskCategories: [],
      },
    ]);

    const response = await request(app)
      .get("/api/v1/dashboard/summary")
      .query({ userId: otherId })
      .set("Authorization", authHeader(ownerId));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      total: 9,
      completed: 4,
      pending: 5,
      today: 2,
      overdue: 1,
      todayTasks: [
        {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          title: "Prepare report",
          description: null,
          status: "TODO",
          priority: "URGENT",
          completedAt: null,
          dueDate: "2026-12-11",
          categoryIds: [],
          categories: [],
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-02T10:00:00.000Z",
          deletedAt: null,
        },
      ],
    });
    expect(response.body.total).toBe(
      response.body.completed + response.body.pending,
    );
    expect(response.body.today + response.body.overdue).toBeLessThanOrEqual(
      response.body.pending,
    );
    expect(response.body.todayTasks.length).toBeLessThanOrEqual(
      response.body.today,
    );

    expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
      where: { id: ownerId },
      select: { timezone: true },
    });
    expect(prismaMock.task.groupBy).toHaveBeenCalledWith({
      by: ["status"],
      where: { userId: ownerId, deletedAt: null },
      _count: { _all: true },
    });
    expect(prismaMock.task.count).toHaveBeenNthCalledWith(1, {
      where: {
        userId: ownerId,
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: { equals: dateOnlyToUtcDate("2026-12-11") },
      },
    });
    expect(prismaMock.task.count).toHaveBeenNthCalledWith(2, {
      where: {
        userId: ownerId,
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: { lt: dateOnlyToUtcDate("2026-12-11") },
      },
    });
    expect(prismaMock.task.findMany).toHaveBeenCalledWith({
      where: {
        userId: ownerId,
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: { equals: dateOnlyToUtcDate("2026-12-11") },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "desc" }],
      take: 20,
      include: {
        taskCategories: { include: { category: true } },
      },
    });
  });

  it.each([
    { label: "missing", timezone: null },
    { label: "invalid", timezone: "Not/AZone" },
  ])("uses the Asia/Tehran date when the stored timezone is $label", async ({
    timezone,
  }) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-12T00:30:00.000Z"));

    prismaMock.user.findUnique.mockResolvedValue({ timezone });
    prismaMock.task.groupBy.mockResolvedValue([]);
    prismaMock.task.count.mockResolvedValue(0);
    prismaMock.task.findMany.mockResolvedValue([]);

    const response = await request(app)
      .get("/api/v1/dashboard/summary")
      .set("Authorization", authHeader(ownerId));

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      total: 0,
      completed: 0,
      pending: 0,
      today: 0,
      overdue: 0,
      todayTasks: [],
    });
    expect(prismaMock.task.count).toHaveBeenNthCalledWith(1, {
      where: {
        userId: ownerId,
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: { equals: dateOnlyToUtcDate("2026-12-12") },
      },
    });
  });

  it("returns a generic server error when summary data cannot be loaded", async () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    prismaMock.user.findUnique.mockRejectedValue(
      new Error("database connection details must not leak"),
    );

    const response = await request(app)
      .get("/api/v1/dashboard/summary")
      .set("Authorization", authHeader(ownerId));

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message: "Internal server error",
      },
    });
    expect(JSON.stringify(response.body)).not.toContain("database connection");
    expect(logError).toHaveBeenCalled();
    expect(prismaMock.task.groupBy).not.toHaveBeenCalled();
  });
});
