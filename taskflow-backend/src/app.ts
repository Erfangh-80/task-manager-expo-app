import express, { type Express } from "express";

import { env } from "./config/env";
import { createCorsMiddleware } from "./middleware/cors";
import { errorHandler } from "./middleware/error-handler";
import { requireJsonContentType } from "./middleware/require-json-content-type";
import { notFoundHandler } from "./middleware/not-found";
import { healthRouter } from "./modules/health/health.routes";
import { authRouter, createAuthRouter } from "./modules/auth/auth.routes";
import type { AuthService } from "./modules/auth/auth.service";
import { categoriesRouter } from "./modules/categories/categories.routes";
import { tasksRouter } from "./modules/tasks/tasks.routes";
import { dashboardRouter } from "./modules/dashboard/dashboard.routes";
import { sessionsRouter } from "./modules/sessions/sessions.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";

export function createApp(options: { authService?: AuthService } = {}): Express {
  const app = express();

  app.disable("x-powered-by");
  // CORS must run before body parsing, routes, and the error handler so
  // preflight requests never depend on application validation.
  app.use(createCorsMiddleware(env.CORS_ALLOWED_ORIGINS));
  app.use("/api/v1", requireJsonContentType);
  app.use(express.json({ limit: "1mb" }));

  app.use("/health", healthRouter);
  app.use(
    "/api/v1/auth",
    options.authService ? createAuthRouter(options.authService) : authRouter,
  );
  app.use("/api/v1", sessionsRouter);
  app.use("/api/v1/notifications", notificationsRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/dashboard", dashboardRouter);
  app.use("/api/v1", tasksRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
