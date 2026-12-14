import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import {
  notificationIdParamsSchema,
  notificationInboxQuerySchema,
  recordTaskReminderSchema,
  updateNotificationPreferencesSchema,
} from "./notifications.schemas";
import {
  createTaskReminderInboxItem,
  getNotificationInbox,
  getNotificationPreferences,
  markInboxItemRead,
  patchNotificationPreferences,
} from "./notifications.service";

function authenticatedUserId(request: Request): string {
  const userId = request.auth?.userId;

  if (!userId) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return userId;
}

export const getNotificationPreferencesHandler: RequestHandler = async (
  request,
  response,
) => {
  response
    .status(200)
    .json(await getNotificationPreferences(authenticatedUserId(request)));
};

export const patchNotificationPreferencesHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const input = updateNotificationPreferencesSchema.parse(request.body);

  response.status(200).json(await patchNotificationPreferences(userId, input));
};

export const getNotificationInboxHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const query = notificationInboxQuerySchema.parse(request.query);

  response.status(200).json(await getNotificationInbox(userId, query));
};

export const createTaskReminderInboxItemHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const { taskId, dueDate } = recordTaskReminderSchema.parse(request.body);
  const result = await createTaskReminderInboxItem(userId, taskId, dueDate);

  response.status(result.created ? 201 : 200).json(result.item);
};

export const markInboxItemReadHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);
  const { notificationId } = notificationIdParamsSchema.parse(request.params);

  response
    .status(200)
    .json(await markInboxItemRead(userId, notificationId));
};
