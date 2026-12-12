import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
import { dashboardSummaryHandler } from "./dashboard.controller";

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);
dashboardRouter.get("/summary", dashboardSummaryHandler);
