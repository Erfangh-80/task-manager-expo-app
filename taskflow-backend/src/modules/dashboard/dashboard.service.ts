import {
  DEFAULT_TIME_ZONE,
  dateOnlyToUtcDate,
  todayInTimeZone,
} from "../tasks/task-dates";
import { findUserTimezone } from "../tasks/tasks.repository";
import { toTaskDto } from "../tasks/tasks.mappers";
import { getDashboardRecords } from "./dashboard.repository";
import type { DashboardSummaryDto } from "./dashboard.types";

export async function getDashboardSummary(
  userId: string,
): Promise<DashboardSummaryDto> {
  const timeZone = (await findUserTimezone(userId)) ?? DEFAULT_TIME_ZONE;
  const today = dateOnlyToUtcDate(todayInTimeZone(timeZone));
  const records = await getDashboardRecords(userId, today);

  const completed =
    records.statusCounts.find(({ status }) => status === "DONE")?._count._all ??
    0;
  const pending = records.statusCounts.reduce(
    (count, group) =>
      group.status === "TODO" || group.status === "IN_PROGRESS"
        ? count + group._count._all
        : count,
    0,
  );
  const total = records.statusCounts.reduce(
    (count, group) => count + group._count._all,
    0,
  );

  return {
    total,
    completed,
    pending,
    today: records.todayCount,
    overdue: records.overdueCount,
    todayTasks: records.todayTasks.map(toTaskDto),
  };
}
