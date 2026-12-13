import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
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

tasksRouter.use(requireAuth);

tasksRouter.get("/trash/tasks", listTrashTasksHandler);
tasksRouter.post("/trash/tasks/:taskId/restore", restoreTaskHandler);

tasksRouter.get("/tasks", listTasksHandler);
tasksRouter.post("/tasks", createTaskHandler);
tasksRouter.get("/tasks/:taskId", getTaskHandler);
tasksRouter.patch("/tasks/:taskId", updateTaskHandler);
tasksRouter.delete("/tasks/:taskId", deleteTaskHandler);
