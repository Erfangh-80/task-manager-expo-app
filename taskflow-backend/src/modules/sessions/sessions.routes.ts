import { Router } from "express";

import { requireAuth } from "../../middleware/require-auth";
import {
  listSessionsHandler,
  revokeAllSessionsHandler,
  revokeSessionHandler,
} from "./sessions.controller";

export const sessionsRouter = Router();

sessionsRouter.get("/sessions", requireAuth, listSessionsHandler);
sessionsRouter.delete("/sessions/:sessionId", requireAuth, revokeSessionHandler);
sessionsRouter.post(
  "/sessions/revoke-all",
  requireAuth,
  revokeAllSessionsHandler,
);
