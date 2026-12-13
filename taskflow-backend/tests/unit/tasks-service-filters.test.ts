import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  countTaskRecordsMock,
  createTaskWithCategoriesMock,
  findActiveTaskByIdMock,
  findTrashedTaskByIdMock,
  findUserTimezoneMock,
  listTaskRecordsMock,
  restoreTaskMock,
  softDeleteTaskMock,
  updateTaskWithCategoriesMock,
} = vi.hoisted(() => ({
  countTaskRecordsMock: vi.fn(),
  createTaskWithCategoriesMock: vi.fn(),
  findActiveTaskByIdMock: vi.fn(),
  findTrashedTaskByIdMock: vi.fn(),
  findUserTimezoneMock: vi.fn(),
  listTaskRecordsMock: vi.fn(),
  restoreTaskMock: vi.fn(),
  softDeleteTaskMock: vi.fn(),
  updateTaskWithCategoriesMock: vi.fn(),
}));

vi.mock("../../src/modules/tasks/tasks.repository", () => ({
  countTaskRecords: countTaskRecordsMock,
  createTaskWithCategories: createTaskWithCategoriesMock,
  findActiveTaskById: findActiveTaskByIdMock,
  findTrashedTaskById: findTrashedTaskByIdMock,
  findUserTimezone: findUserTimezoneMock,
  listTaskRecords: listTaskRecordsMock,
  restoreTask: restoreTaskMock,
  softDeleteTask: softDeleteTaskMock,
  updateTaskWithCategories: updateTaskWithCategoriesMock,
}));

import {
  listTasks,
  restoreTask as restoreTaskService,
} from "../../src/modules/tasks/tasks.service";
import { dateOnlyToUtcDate } from "../../src/modules/tasks/task-dates";

const FIXED_NOW = new Date("2026-12-12T00:30:00.000Z");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(FIXED_NOW);
  listTaskRecordsMock.mockReset().mockResolvedValue([]);
  countTaskRecordsMock.mockReset().mockResolvedValue(0);
  findActiveTaskByIdMock.mockReset();
  findTrashedTaskByIdMock.mockReset();
  restoreTaskMock.mockReset();
  findUserTimezoneMock.mockReset().mockResolvedValue("America/New_York");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("task restoration after permanent deletion", () => {
  it("returns 404 when the repository reports the task no longer exists", async () => {
    restoreTaskMock.mockResolvedValue("not_found");

    await expect(
      restoreTaskService("user-1", "deleted-task-id"),
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });

    expect(restoreTaskMock).toHaveBeenCalledWith(
      "user-1",
      "deleted-task-id",
      expect.any(Date),
    );
    expect(findActiveTaskByIdMock).not.toHaveBeenCalled();
  });
});

describe("task date-filter intersections", () => {
  it("combines today with inclusive date-range bounds", async () => {
    await listTasks("user-1", {
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      today: true,
      sort: "-createdAt",
      page: 1,
      pageSize: 20,
    });

    expect(findUserTimezoneMock).toHaveBeenCalledWith("user-1");
    expect(listTaskRecordsMock).toHaveBeenCalledWith(
      {
        userId: "user-1",
        deletedAt: null,
        status: { in: ["TODO", "IN_PROGRESS"] },
        dueDate: {
          gte: dateOnlyToUtcDate("2026-12-01"),
          lte: dateOnlyToUtcDate("2026-12-31"),
          equals: dateOnlyToUtcDate("2026-12-11"),
        },
      },
      expect.any(Array),
      0,
      20,
    );
  });

  it("combines overdue with a range instead of dropping the timezone boundary", async () => {
    await listTasks("user-1", {
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
      overdue: true,
      sort: "-createdAt",
      page: 1,
      pageSize: 20,
    });

    expect(listTaskRecordsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        dueDate: {
          gte: dateOnlyToUtcDate("2026-12-01"),
          lte: dateOnlyToUtcDate("2026-12-31"),
          lt: dateOnlyToUtcDate("2026-12-11"),
        },
      }),
      expect.any(Array),
      0,
      20,
    );
  });

  it("returns an empty page when an exact date contradicts today or overdue", async () => {
    const todayResult = await listTasks("user-1", {
      dueDate: "2026-12-12",
      today: true,
      sort: "-createdAt",
      page: 1,
      pageSize: 20,
    });
    const overdueResult = await listTasks("user-1", {
      dueDate: "2026-12-11",
      overdue: true,
      sort: "-createdAt",
      page: 1,
      pageSize: 20,
    });

    expect(todayResult).toMatchObject({ items: [], total: 0 });
    expect(overdueResult).toMatchObject({ items: [], total: 0 });
    expect(listTaskRecordsMock).not.toHaveBeenCalled();
    expect(countTaskRecordsMock).not.toHaveBeenCalled();
  });
});
