import { beforeEach, describe, expect, it, vi } from "vitest";
const { repository } = vi.hoisted(() => ({
  repository: {
    findCategoryById: vi.fn(),
    listCategoryTasks: vi.fn(),
  },
}));

vi.mock("../../src/modules/categories/categories.repository", () => repository);

import { listCategoryTasks } from "../../src/modules/categories/categories.service";

const ownerId = "11111111-1111-4111-8111-111111111111";
const categoryId = "22222222-2222-4222-8222-222222222222";
const personalCategoryId = "44444444-4444-4444-8444-444444444444";
const taskId = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.clearAllMocks();
  repository.findCategoryById.mockResolvedValue({ id: categoryId });
  repository.listCategoryTasks.mockResolvedValue({
    items: [
      {
        id: taskId,
        title: "Prepare review",
        description: "Draft notes",
        status: "TODO",
        priority: "HIGH",
        completedAt: null,
        dueDate: new Date("2026-12-20T00:00:00.000Z"),
        categoryIds: [categoryId],
        createdAt: new Date("2026-12-10T12:00:00.000Z"),
        updatedAt: new Date("2026-12-11T12:00:00.000Z"),
        deletedAt: null,
        taskCategories: [
          { category: { id: categoryId, name: "Work", color: null } },
          {
            category: {
              id: personalCategoryId,
              name: "Personal",
              color: "#123456",
            },
          },
        ],
      },
    ],
    page: 1,
    pageSize: 25,
    total: 1,
  });
});

describe("category-scoped task preview", () => {
  it("returns active and trashed tasks with full preview details", async () => {
    await expect(listCategoryTasks(ownerId, categoryId, { page: 1, pageSize: 25 }))
      .resolves.toEqual({
        items: [
          expect.objectContaining({
            id: taskId,
            title: "Prepare review",
            categoryIds: [personalCategoryId, categoryId],
            categories: [
              { id: personalCategoryId, name: "Personal", color: "#123456" },
              { id: categoryId, name: "Work", color: null },
            ],
          }),
        ],
        page: 1,
        pageSize: 25,
        total: 1,
      });

    expect(repository.listCategoryTasks).toHaveBeenCalledWith({
      userId: ownerId,
      categoryId,
      page: 1,
      pageSize: 25,
    });
  });

  it("does not expose a category's tasks to another owner", async () => {
    repository.findCategoryById.mockResolvedValue(null);

    await expect(
      listCategoryTasks(ownerId, categoryId, { page: 1, pageSize: 25 }),
    ).rejects.toMatchObject({ statusCode: 404, code: "NOT_FOUND" });

    expect(repository.listCategoryTasks).not.toHaveBeenCalled();
  });
});
