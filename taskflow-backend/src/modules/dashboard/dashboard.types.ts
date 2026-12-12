import type { TaskDto } from "../tasks/tasks.types";

export interface DashboardSummaryDto {
  total: number;
  completed: number;
  pending: number;
  today: number;
  overdue: number;
  todayTasks: TaskDto[];
}
