import type {
  CreateTaskInput,
  ListTasksParams,
  Task,
  TaskListResponse,
  UpdateTaskInput,
} from "../types";

export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

function buildSearch(params: ListTasksParams): string {
  const search = new URLSearchParams();

  if (params.q) {
    search.set("q", params.q);
  }
  if (params.status) {
    search.set("status", params.status);
  }
  if (params.priority) {
    search.set("priority", params.priority);
  }
  if (params.categoryId) {
    search.set("categoryId", params.categoryId);
  }
  if (params.dueDate) {
    search.set("dueDate", params.dueDate);
  }
  if (params.dueFrom) {
    search.set("dueFrom", params.dueFrom);
  }
  if (params.dueTo) {
    search.set("dueTo", params.dueTo);
  }
  if (params.today) {
    search.set("today", "true");
  }
  if (params.overdue) {
    search.set("overdue", "true");
  }
  if (params.sort && params.sort !== "default") {
    search.set("sort", params.sort);
  }
  if (params.page) {
    search.set("page", String(params.page));
  }
  if (params.pageSize) {
    search.set("pageSize", String(params.pageSize));
  }

  return search.toString();
}

export function createTasksApi(request: AuthenticatedRequest) {
  return {
    list(
      params: ListTasksParams,
      signal?: AbortSignal,
    ): Promise<TaskListResponse> {
      const suffix = buildSearch(params);

      return request<TaskListResponse>(
        `/api/v1/tasks${suffix ? `?${suffix}` : ""}`,
        signal ? { signal } : {},
      );
    },

    listCategoryTasks(
      categoryId: string,
      page = 1,
      pageSize = 50,
      signal?: AbortSignal,
    ): Promise<TaskListResponse> {
      const search = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });

      return request<TaskListResponse>(
        `/api/v1/categories/${categoryId}/tasks?${search.toString()}`,
        signal ? { signal } : {},
      );
    },

    get(id: string, signal?: AbortSignal): Promise<Task> {
      return request<Task>(
        `/api/v1/tasks/${id}`,
        signal ? { signal } : {},
      );
    },

    create(input: CreateTaskInput): Promise<Task> {
      return request<Task>("/api/v1/tasks", {
        method: "POST",
        body: JSON.stringify(input),
      });
    },

    update(id: string, input: UpdateTaskInput): Promise<Task> {
      return request<Task>(`/api/v1/tasks/${id}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
    },

    remove(id: string): Promise<void> {
      return request<void>(`/api/v1/tasks/${id}`, { method: "DELETE" });
    },

    listTrash(
      page: number,
      pageSize: number,
      signal?: AbortSignal,
    ): Promise<TaskListResponse> {
      const search = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });

      return request<TaskListResponse>(
        `/api/v1/trash/tasks?${search.toString()}`,
        signal ? { signal } : {},
      );
    },

    restore(id: string): Promise<Task> {
      return request<Task>(`/api/v1/trash/tasks/${id}/restore`, {
        method: "POST",
      });
    },
  };
}

export type TasksApi = ReturnType<typeof createTasksApi>;
