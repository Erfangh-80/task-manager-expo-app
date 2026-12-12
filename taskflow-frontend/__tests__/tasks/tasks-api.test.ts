import { createTasksApi } from "../../src/features/tasks/api/tasks-api";

const request = jest.fn();

beforeEach(() => {
  request.mockReset();
});

describe("tasks API", () => {
  it("builds a list URL with filters, pagination, and sort", async () => {
    request.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    const api = createTasksApi(request);

    await api.list({
      q: "deep work",
      status: "TODO",
      priority: "HIGH",
      categoryId: "cat-1",
      today: true,
      sort: "dueDate",
      page: 2,
      pageSize: 20,
    });

    expect(request).toHaveBeenCalledWith(
      "/api/v1/tasks?q=deep+work&status=TODO&priority=HIGH&categoryId=cat-1&today=true&sort=dueDate&page=2&pageSize=20",
      {},
    );
  });

  it("serializes exact-date and date-range filters with the selected category", async () => {
    request.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    const api = createTasksApi(request);

    await api.list({
      categoryId: "cat-1",
      dueFrom: "2026-12-01",
      dueTo: "2026-12-31",
    });

    expect(request).toHaveBeenCalledWith(
      "/api/v1/tasks?categoryId=cat-1&dueFrom=2026-12-01&dueTo=2026-12-31",
      {},
    );

    request.mockClear();
    await api.list({ dueDate: "2026-12-12" });
    expect(request).toHaveBeenCalledWith(
      "/api/v1/tasks?dueDate=2026-12-12",
      {},
    );
  });

  it("omits the default sort and empty values and forwards the signal", async () => {
    request.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    const api = createTasksApi(request);
    const controller = new AbortController();

    await api.list({ sort: "default", page: 1 }, controller.signal);

    expect(request).toHaveBeenCalledWith("/api/v1/tasks?page=1", {
      signal: controller.signal,
    });
  });

  it("gets a task by id", async () => {
    request.mockResolvedValue({ id: "task-1" });
    const api = createTasksApi(request);
    const controller = new AbortController();

    await api.get("task-1", controller.signal);

    expect(request).toHaveBeenCalledWith("/api/v1/tasks/task-1", {
      signal: controller.signal,
    });
  });

  it("creates a task with a JSON body", async () => {
    request.mockResolvedValue({ id: "task-1" });
    const api = createTasksApi(request);

    await api.create({ title: "Write", status: "TODO", priority: "MEDIUM" });

    expect(request).toHaveBeenCalledWith("/api/v1/tasks", {
      method: "POST",
      body: JSON.stringify({
        title: "Write",
        status: "TODO",
        priority: "MEDIUM",
      }),
    });
  });

  it("patches a task with only changed fields", async () => {
    request.mockResolvedValue({ id: "task-1" });
    const api = createTasksApi(request);

    await api.update("task-1", { status: "DONE", categoryIds: [] });

    expect(request).toHaveBeenCalledWith("/api/v1/tasks/task-1", {
      method: "PATCH",
      body: JSON.stringify({ status: "DONE", categoryIds: [] }),
    });
  });

  it("deletes a task", async () => {
    request.mockResolvedValue(undefined);
    const api = createTasksApi(request);

    await expect(api.remove("task-1")).resolves.toBeUndefined();

    expect(request).toHaveBeenCalledWith("/api/v1/tasks/task-1", {
      method: "DELETE",
    });
  });

  it("lists all category tasks, including trashed tasks, with pagination and cancellation", async () => {
    request.mockResolvedValue({ items: [], page: 1, pageSize: 50, total: 0 });
    const api = createTasksApi(request);
    const controller = new AbortController();

    await api.listCategoryTasks("cat-1", 2, 50, controller.signal);

    expect(request).toHaveBeenCalledWith(
      "/api/v1/categories/cat-1/tasks?page=2&pageSize=50",
      { signal: controller.signal },
    );
  });

  it("lists trash with pagination", async () => {
    request.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 });
    const api = createTasksApi(request);

    await api.listTrash(2, 20);

    expect(request).toHaveBeenCalledWith(
      "/api/v1/trash/tasks?page=2&pageSize=20",
      {},
    );
  });

  it("restores a trashed task", async () => {
    request.mockResolvedValue({ id: "task-1" });
    const api = createTasksApi(request);

    await api.restore("task-1");

    expect(request).toHaveBeenCalledWith("/api/v1/trash/tasks/task-1/restore", {
      method: "POST",
    });
  });
});
