import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import { getDashboardSummary } from "./dashboard.service";

function authenticatedUserId(request: Request): string {
  const userId = request.auth?.userId;

  if (!userId) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return userId;
}

export const dashboardSummaryHandler: RequestHandler = async (
  request,
  response,
) => {
  const userId = authenticatedUserId(request);

  response.status(200).json(await getDashboardSummary(userId));
};
