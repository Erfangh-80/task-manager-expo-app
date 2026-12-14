import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
import {
  createTaskReminderInboxItemHandler,
  getNotificationInboxHandler,
  getNotificationPreferencesHandler,
  markInboxItemReadHandler,
  patchNotificationPreferencesHandler,
} from "./notifications.controller";

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);
notificationsRouter.get("/preferences", getNotificationPreferencesHandler);
notificationsRouter.patch("/preferences", patchNotificationPreferencesHandler);
notificationsRouter.get("/inbox", getNotificationInboxHandler);
notificationsRouter.post(
  "/inbox/task-reminders",
  createTaskReminderInboxItemHandler,
);
notificationsRouter.patch(
  "/inbox/:notificationId/read",
  markInboxItemReadHandler,
);
