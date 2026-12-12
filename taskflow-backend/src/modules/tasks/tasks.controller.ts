import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import {
  createTaskSchema,
  listTasksQuerySchema,
  taskIdParamsSchema,
  trashTasksQuerySchema,
  updateTaskSchema,
} from "./tasks.schemas";
import {
  createTask,
  deleteTask,
  getTask,
  listTasks,
  listTrashTasks,
  restoreTask,
  updateTask,
} from "./tasks.service";

function authenticatedUserId(request: Request): string {
  const userId = request.auth?.userId;

  if (!userId) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return userId;
}

export const listTasksHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const query = listTasksQuerySchema.parse(request.query);

  response.status(200).json(await listTasks(userId, query));
};

export const createTaskHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const input = createTaskSchema.parse(request.body);

  response.status(201).json(await createTask(userId, input));
};

export const getTaskHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { taskId } = taskIdParamsSchema.parse(request.params);

  response.status(200).json(await getTask(userId, taskId));
};

export const updateTaskHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { taskId } = taskIdParamsSchema.parse(request.params);
  const input = updateTaskSchema.parse(request.body);

  response.status(200).json(await updateTask(userId, taskId, input));
};

export const deleteTaskHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { taskId } = taskIdParamsSchema.parse(request.params);

  await deleteTask(userId, taskId);
  response.status(204).send();
};

export const listTrashTasksHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const query = trashTasksQuerySchema.parse(request.query);

  response.status(200).json(
    await listTrashTasks(userId, query.page, query.pageSize),
  );
};

export const restoreTaskHandler: RequestHandler = async (request, response) => {
  const userId = authenticatedUserId(request);
  const { taskId } = taskIdParamsSchema.parse(request.params);

  response.status(200).json(await restoreTask(userId, taskId));
};
