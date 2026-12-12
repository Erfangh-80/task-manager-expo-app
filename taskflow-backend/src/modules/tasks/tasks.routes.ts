import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
import { createTaskRateLimit } from "../../middleware/task-rate-limit";
import {
  createTaskHandler,
  deleteTaskHandler,
  getTaskHandler,
  listTasksHandler,
  listTrashTasksHandler,
  restoreTaskHandler,
  updateTaskHandler,
} from "./tasks.controller";

export const tasksRouter = Router();
const taskMutationRateLimit = createTaskRateLimit();

tasksRouter.use(requireAuth);

tasksRouter.get("/trash/tasks", listTrashTasksHandler);
tasksRouter.post(
  "/trash/tasks/:taskId/restore",
  taskMutationRateLimit,
  restoreTaskHandler,
);

tasksRouter.get("/tasks", listTasksHandler);
tasksRouter.post("/tasks", taskMutationRateLimit, createTaskHandler);
tasksRouter.get("/tasks/:taskId", getTaskHandler);
tasksRouter.patch("/tasks/:taskId", taskMutationRateLimit, updateTaskHandler);
tasksRouter.delete("/tasks/:taskId", taskMutationRateLimit, deleteTaskHandler);
