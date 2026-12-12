export type TaskStatus = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type TaskSort =
  | "default"
  | "dueDate"
  | "-dueDate"
  | "createdAt"
  | "-createdAt"
  | "updatedAt"
  | "-updatedAt"
  | "title"
  | "-title";

export interface TaskCategorySummary {
  id: string;
  name: string;
  color: string | null;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  completedAt: string | null;
  dueDate: string | null;
  categoryIds: string[];
  categories: TaskCategorySummary[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface TaskListResponse {
  items: Task[];
  page: number;
  pageSize: number;
  total: number;
}

export interface TaskFilters {
  q?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  categoryId?: string;
  dueDate?: string;
  dueFrom?: string;
  dueTo?: string;
  today?: boolean;
  overdue?: boolean;
  sort?: TaskSort;
}

export interface ListTasksParams extends TaskFilters {
  page?: number;
  pageSize?: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  categoryIds?: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueDate?: string | null;
  categoryIds?: string[];
}
