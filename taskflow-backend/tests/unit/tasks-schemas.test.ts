import { describe, expect, it } from "vitest";

import {
  createTaskSchema,
  listTasksQuerySchema,
  trashTasksQuerySchema,
  updateTaskSchema,
} from "../../src/modules/tasks/tasks.schemas";

const UUID_A = "11111111-1111-4111-8111-111111111111";
const UUID_B = "22222222-2222-4222-8222-222222222222";

describe("createTaskSchema", () => {
  it("applies approved defaults", () => {
    const result = createTaskSchema.parse({ title: "Write report" });

    expect(result).toEqual({
      title: "Write report",
      status: "TODO",
      priority: "MEDIUM",
      categoryIds: [],
    });
  });

  it("trims the title and description", () => {
    const result = createTaskSchema.parse({
      title: "  Write report  ",
      description: "  Quarterly numbers  ",
    });

    expect(result.title).toBe("Write report");
    expect(result.description).toBe("Quarterly numbers");
  });

  it("normalizes a blank description to null", () => {
    expect(
      createTaskSchema.parse({ title: "Task", description: "   " })
        .description,
    ).toBeNull();
  });

  it.each(["", "   ", "\u200C", "\u064B\u064C"])(
    "rejects a blank or canonically empty title %j",
    (title) => {
      expect(createTaskSchema.safeParse({ title }).success).toBe(false);
    },
  );

  it("rejects a title longer than 200 code points", () => {
    expect(
      createTaskSchema.safeParse({ title: "a".repeat(201) }).success,
    ).toBe(false);
  });

  it("rejects control and bidi override characters in the title", () => {
    expect(
      createTaskSchema.safeParse({ title: "Task\u202Eevil" }).success,
    ).toBe(false);
  });

  it("allows line breaks in the description", () => {
    expect(
      createTaskSchema.parse({ title: "Task", description: "line 1\nline 2" })
        .description,
    ).toBe("line 1\nline 2");
  });

  it("rejects a description longer than 5000 code points", () => {
    expect(
      createTaskSchema.safeParse({
        title: "Task",
        description: "a".repeat(5001),
      }).success,
    ).toBe(false);
  });

  it("accepts a valid DATE-only due date and null", () => {
    expect(
      createTaskSchema.parse({ title: "Task", dueDate: "2026-12-10" }).dueDate,
    ).toBe("2026-12-10");
    expect(
      createTaskSchema.parse({ title: "Task", dueDate: null }).dueDate,
    ).toBeNull();
  });

  it.each(["2026-02-29", "2026-12-10T10:00:00.000Z", "2026-1-1"])(
    "rejects invalid due date %s",
    (dueDate) => {
      expect(
        createTaskSchema.safeParse({ title: "Task", dueDate }).success,
      ).toBe(false);
    },
  );

  it("deduplicates category ids", () => {
    const result = createTaskSchema.parse({
      title: "Task",
      categoryIds: [UUID_A, UUID_A, UUID_B],
    });

    expect(result.categoryIds).toEqual([UUID_A, UUID_B]);
  });

  it("rejects non-UUID category ids", () => {
    expect(
      createTaskSchema.safeParse({ title: "Task", categoryIds: ["nope"] })
        .success,
    ).toBe(false);
  });

  it("rejects more than 100 category ids", () => {
    const ids = Array.from(
      { length: 101 },
      (_, index) =>
        `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );

    expect(
      createTaskSchema.safeParse({ title: "Task", categoryIds: ids }).success,
    ).toBe(false);
  });

  it("strips server-managed fields", () => {
    const result = createTaskSchema.parse({
      title: "Task",
      userId: "someone-else",
      completedAt: "2026-12-10T00:00:00.000Z",
      deletedAt: "2026-12-10T00:00:00.000Z",
      searchKey: "hack",
    }) as Record<string, unknown>;

    expect(result).not.toHaveProperty("userId");
    expect(result).not.toHaveProperty("completedAt");
    expect(result).not.toHaveProperty("deletedAt");
    expect(result).not.toHaveProperty("searchKey");
  });
});

describe("updateTaskSchema", () => {
  it("accepts a partial update", () => {
    expect(updateTaskSchema.parse({ title: "Renamed" })).toEqual({
      title: "Renamed",
    });
  });

  it("rejects an empty update", () => {
    expect(updateTaskSchema.safeParse({}).success).toBe(false);
  });

  it("rejects an update with only unknown fields", () => {
    expect(updateTaskSchema.safeParse({ completedAt: null }).success).toBe(
      false,
    );
  });

  it("allows clearing description and due date", () => {
    expect(
      updateTaskSchema.parse({ description: null, dueDate: null }),
    ).toEqual({ description: null, dueDate: null });
  });

  it("allows clearing category assignments", () => {
    expect(updateTaskSchema.parse({ categoryIds: [] })).toEqual({
      categoryIds: [],
    });
  });
});

describe("listTasksQuerySchema", () => {
  it("applies pagination and sort defaults", () => {
    expect(listTasksQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
      sort: "default",
    });
  });

  it("coerces numeric query strings", () => {
    expect(
      listTasksQuerySchema.parse({ page: "2", pageSize: "50" }),
    ).toMatchObject({ page: 2, pageSize: 50 });
  });

  it("parses boolean query strings literally", () => {
    expect(listTasksQuerySchema.parse({ today: "true" }).today).toBe(true);
    expect(listTasksQuerySchema.parse({ today: "false" }).today).toBe(false);
  });

  it("rejects an invalid boolean literal", () => {
    expect(listTasksQuerySchema.safeParse({ overdue: "yes" }).success).toBe(
      false,
    );
  });

  it("rejects today and overdue together", () => {
    expect(
      listTasksQuerySchema.safeParse({ today: "true", overdue: "true" })
        .success,
    ).toBe(false);
  });

  it("rejects an exact due date combined with a range", () => {
    expect(
      listTasksQuerySchema.safeParse({
        dueDate: "2026-12-10",
        dueFrom: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("rejects a reversed date range", () => {
    expect(
      listTasksQuerySchema.safeParse({
        dueFrom: "2026-12-10",
        dueTo: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("accepts an equal date range", () => {
    expect(
      listTasksQuerySchema.safeParse({
        dueFrom: "2026-12-10",
        dueTo: "2026-12-10",
      }).success,
    ).toBe(true);
  });

  it("rejects an unsupported sort token", () => {
    expect(listTasksQuerySchema.safeParse({ sort: "nope" }).success).toBe(
      false,
    );
    expect(listTasksQuerySchema.safeParse({ sort: "-default" }).success).toBe(
      false,
    );
  });

  it("accepts supported sort tokens", () => {
    for (const sort of [
      "default",
      "priority",
      "-priority",
      "dueDate",
      "-dueDate",
      "createdAt",
      "-createdAt",
      "updatedAt",
      "-updatedAt",
      "title",
      "-title",
    ]) {
      expect(listTasksQuerySchema.safeParse({ sort }).success).toBe(true);
    }
  });

  it("trims search input and restricts it to 100 code points", () => {
    expect(listTasksQuerySchema.parse({ q: "  report  " }).q).toBe("report");
    expect(
      listTasksQuerySchema.safeParse({ q: "a".repeat(101) }).success,
    ).toBe(false);
  });

  it("rejects an invalid page size", () => {
    expect(listTasksQuerySchema.safeParse({ pageSize: "101" }).success).toBe(
      false,
    );
    expect(listTasksQuerySchema.safeParse({ page: "0" }).success).toBe(false);
  });
});

describe("trashTasksQuerySchema", () => {
  it("applies pagination defaults and strips filters", () => {
    expect(
      trashTasksQuerySchema.parse({ q: "ignored", status: "DONE" }),
    ).toEqual({ page: 1, pageSize: 20 });
  });
});
