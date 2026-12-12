import type { Task } from "../tasks/types";

export interface DashboardSummary {
  total: number;
  completed: number;
  pending: number;
  today: number;
  overdue: number;
  todayTasks: Task[];
}
