export type TaskStatusValue = "TODO" | "IN_PROGRESS" | "DONE";
export type TaskPriorityValue = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface TaskCategorySummaryDto {
  id: string;
  name: string;
  color: string | null;
}

export interface TaskDto {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatusValue;
  priority: TaskPriorityValue;
  completedAt: string | null;
  dueDate: string | null;
  categoryIds: string[];
  categories: TaskCategorySummaryDto[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface TaskListDto {
  items: TaskDto[];
  page: number;
  pageSize: number;
  total: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  status: TaskStatusValue;
  priority: TaskPriorityValue;
  dueDate?: string | null;
  categoryIds: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatusValue;
  priority?: TaskPriorityValue;
  dueDate?: string | null;
  categoryIds?: string[];
}

export interface ListTasksInput {
  status?: TaskStatusValue;
  priority?: TaskPriorityValue;
  categoryId?: string;
  dueDate?: string;
  dueFrom?: string;
  dueTo?: string;
  today?: boolean;
  overdue?: boolean;
  q?: string;
  sort: string;
  page: number;
  pageSize: number;
}
