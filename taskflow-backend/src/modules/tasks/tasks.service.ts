import type { Prisma } from "../../generated/prisma/client";
import { HttpError } from "../../shared/http-error";
import { canonicalizeText } from "../categories/canonicalize";
import { dateOnlyToUtcDate, todayInTimeZone } from "./task-dates";
import { toTaskDto } from "./tasks.mappers";
import {
  countTaskRecords,
  createTaskWithCategories,
  findActiveTaskById,
  findTrashedTaskById,
  findUserTimezone,
  listTaskRecords,
  restoreTask as restoreTaskRecord,
  softDeleteTask,
  updateTaskWithCategories,
} from "./tasks.repository";
import type {
  CreateTaskInput,
  ListTasksInput,
  TaskListDto,
  UpdateTaskInput,
} from "./tasks.types";

function taskNotFound(): HttpError {
  return new HttpError(404, "Task not found", "NOT_FOUND");
}

function categoryNotFound(): HttpError {
  return new HttpError(404, "Category not found", "NOT_FOUND");
}

function taskLimitReached(): HttpError {
  return new HttpError(409, "Active task limit reached", "TASK_LIMIT_REACHED");
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function isPendingStatus(
  status: ListTasksInput["status"],
): status is "TODO" | "IN_PROGRESS" {
  return status === "TODO" || status === "IN_PROGRESS";
}

function orderByFor(
  sort: string,
): Prisma.TaskOrderByWithRelationInput[] {
  const tieBreaker: Prisma.TaskOrderByWithRelationInput = { id: "desc" };

  switch (sort) {
    case "dueDate":
      return [{ dueDate: { sort: "asc", nulls: "last" } }, tieBreaker];
    case "-dueDate":
      return [{ dueDate: { sort: "desc", nulls: "last" } }, tieBreaker];
    case "createdAt":
      return [{ createdAt: "asc" }, tieBreaker];
    case "-createdAt":
      return [{ createdAt: "desc" }, tieBreaker];
    case "updatedAt":
      return [{ updatedAt: "asc" }, tieBreaker];
    case "-updatedAt":
      return [{ updatedAt: "desc" }, tieBreaker];
    case "title":
      return [{ title: "asc" }, tieBreaker];
    case "-title":
      return [{ title: "desc" }, tieBreaker];
    case "default":
    default:
      return [
        { priority: "desc" },
        { dueDate: { sort: "asc", nulls: "last" } },
        { createdAt: "desc" },
        tieBreaker,
      ];
  }
}

function sameIdSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }

  const rightSet = new Set(right);
  return left.every((id) => rightSet.has(id));
}

interface ActiveFilterResult {
  where: Prisma.TaskWhereInput;
  forceEmpty: boolean;
}

async function buildActiveWhere(
  userId: string,
  query: ListTasksInput,
): Promise<ActiveFilterResult> {
  const where: Prisma.TaskWhereInput = { userId, deletedAt: null };
  let forceEmpty = false;

  if (query.status) {
    const pendingOnly = query.today === true || query.overdue === true;

    if (pendingOnly) {
      if (isPendingStatus(query.status)) {
        where.status = query.status;
      } else {
        // A DONE filter combined with today/overdue can never match because
        // those views are defined over pending tasks.
        forceEmpty = true;
      }
    } else {
      where.status = query.status;
    }
  } else if (query.today === true || query.overdue === true) {
    where.status = { in: ["TODO", "IN_PROGRESS"] };
  }

  if (query.priority) {
    where.priority = query.priority;
  }

  if (query.categoryId) {
    where.taskCategories = {
      some: { categoryId: query.categoryId, userId },
    };
  }

  const hasTodayFilter = query.today === true || query.overdue === true;
  const userToday = hasTodayFilter
    ? todayInTimeZone((await findUserTimezone(userId)) ?? "Asia/Tehran")
    : null;

  const dueDateFilter: {
    equals?: Date;
    gte?: Date;
    lte?: Date;
    lt?: Date;
  } = {};

  if (query.dueDate) {
    dueDateFilter.equals = dateOnlyToUtcDate(query.dueDate);

    if (
      (query.today === true && query.dueDate !== userToday) ||
      (query.overdue === true && userToday !== null && query.dueDate >= userToday)
    ) {
      forceEmpty = true;
    }
  }

  if (query.dueFrom) {
    dueDateFilter.gte = dateOnlyToUtcDate(query.dueFrom);
  }
  if (query.dueTo) {
    dueDateFilter.lte = dateOnlyToUtcDate(query.dueTo);
  }
  if (query.today === true && userToday) {
    dueDateFilter.equals = dateOnlyToUtcDate(userToday);
  }
  if (query.overdue === true && userToday) {
    dueDateFilter.lt = dateOnlyToUtcDate(userToday);
  }
  if (query.today === true && query.overdue === true) {
    forceEmpty = true;
  }

  if (Object.keys(dueDateFilter).length > 0) {
    where.dueDate = dueDateFilter;
  }

  const rawSearch = query.q?.trim() ?? "";

  if (rawSearch.length > 0) {
    const canonical = canonicalizeText(rawSearch);

    if (canonical.length === 0) {
      forceEmpty = true;
    } else {
      where.searchKey = { contains: escapeLike(canonical) };
    }
  }

  return { where, forceEmpty };
}

export async function createTask(
  userId: string,
  input: CreateTaskInput,
): Promise<ReturnType<typeof toTaskDto>> {
  const result = await createTaskWithCategories({
    userId,
    title: input.title,
    description: input.description ?? null,
    status: input.status,
    priority: input.priority,
    completedAt: input.status === "DONE" ? new Date() : null,
    dueDate: input.dueDate ? dateOnlyToUtcDate(input.dueDate) : null,
    categoryIds: input.categoryIds,
  });

  if (result.status === "category_not_found") {
    throw categoryNotFound();
  }

  if (result.status === "limit_reached") {
    throw taskLimitReached();
  }

  return toTaskDto(result.task);
}

export async function listTasks(
  userId: string,
  query: ListTasksInput,
): Promise<TaskListDto> {
  const { where, forceEmpty } = await buildActiveWhere(userId, query);

  if (forceEmpty) {
    return {
      items: [],
      page: query.page,
      pageSize: query.pageSize,
      total: 0,
    };
  }

  const skip = (query.page - 1) * query.pageSize;
  const [rows, total] = await Promise.all([
    listTaskRecords(
      where,
      orderByFor(query.sort),
      skip,
      query.pageSize,
    ),
    countTaskRecords(where),
  ]);

  return {
    items: rows.map(toTaskDto),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

export async function getTask(
  userId: string,
  taskId: string,
): Promise<ReturnType<typeof toTaskDto>> {
  const task = await findActiveTaskById(userId, taskId);

  if (!task) {
    throw taskNotFound();
  }

  return toTaskDto(task);
}

export async function updateTask(
  userId: string,
  taskId: string,
  input: UpdateTaskInput,
): Promise<ReturnType<typeof toTaskDto>> {
  const current = await findActiveTaskById(userId, taskId);

  if (!current) {
    throw taskNotFound();
  }

  const data: Prisma.TaskUpdateManyMutationInput = {};
  let changed = false;

  if (input.title !== undefined && input.title !== current.title) {
    data.title = input.title;
    changed = true;
  }

  if (
    input.description !== undefined &&
    (input.description ?? null) !== current.description
  ) {
    data.description = input.description ?? null;
    changed = true;
  }

  if (input.dueDate !== undefined) {
    const currentDueDate = current.dueDate
      ? current.dueDate.toISOString().slice(0, 10)
      : null;
    const nextDueDate = input.dueDate ?? null;

    if (currentDueDate !== nextDueDate) {
      data.dueDate = nextDueDate ? dateOnlyToUtcDate(nextDueDate) : null;
      changed = true;
    }
  }

  if (input.priority !== undefined && input.priority !== current.priority) {
    data.priority = input.priority;
    changed = true;
  }

  if (input.status !== undefined && input.status !== current.status) {
    data.status = input.status;
    data.completedAt =
      input.status === "DONE" ? new Date() : null;
    changed = true;
  }

  const currentCategoryIds = current.taskCategories.map(
    (assignment) => assignment.categoryId,
  );
  const categoryChanged =
    input.categoryIds !== undefined &&
    !sameIdSet(input.categoryIds, currentCategoryIds);

  if (!changed && !categoryChanged) {
    return toTaskDto(current);
  }

  data.updatedAt = new Date();

  const result = await updateTaskWithCategories({
    userId,
    taskId,
    data,
    ...(categoryChanged ? { categoryIds: input.categoryIds } : {}),
  });

  if (result.status === "category_not_found") {
    throw categoryNotFound();
  }

  if (result.status === "not_found") {
    throw taskNotFound();
  }

  return toTaskDto(result.task);
}

export async function deleteTask(
  userId: string,
  taskId: string,
): Promise<void> {
  const count = await softDeleteTask(userId, taskId, new Date());

  if (count === 0 && !(await findTrashedTaskById(userId, taskId))) {
    throw taskNotFound();
  }
}

export async function listTrashTasks(
  userId: string,
  page: number,
  pageSize: number,
): Promise<TaskListDto> {
  const where: Prisma.TaskWhereInput = {
    userId,
    deletedAt: { not: null },
  };
  const orderBy: Prisma.TaskOrderByWithRelationInput[] = [
    { deletedAt: "desc" },
    { id: "desc" },
  ];
  const skip = (page - 1) * pageSize;
  const [rows, total] = await Promise.all([
    listTaskRecords(where, orderBy, skip, pageSize),
    countTaskRecords(where),
  ]);

  return {
    items: rows.map(toTaskDto),
    page,
    pageSize,
    total,
  };
}

export async function restoreTask(
  userId: string,
  taskId: string,
): Promise<ReturnType<typeof toTaskDto>> {
  const result = await restoreTaskRecord(userId, taskId, new Date());

  if (result === "not_found") {
    throw taskNotFound();
  }

  if (result === "limit_reached") {
    throw taskLimitReached();
  }

  const restored = await findActiveTaskById(userId, taskId);

  if (!restored) {
    throw taskNotFound();
  }

  return toTaskDto(restored);
}
