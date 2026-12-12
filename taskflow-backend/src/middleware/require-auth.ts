import type { RequestHandler } from "express";

import { HttpError } from "../shared/http-error";
import { verifyAccessToken } from "../modules/auth/access-token";

const BEARER_PATTERN = /^Bearer\s+(.+)$/i;

export const requireAuth: RequestHandler = (request, _response, next) => {
  const header = request.get("authorization");

  if (!header) {
    next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
    return;
  }

  const match = BEARER_PATTERN.exec(header.trim());

  if (!match?.[1]) {
    next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
    return;
  }

  try {
    const claims = verifyAccessToken(match[1]);
    request.auth = { userId: claims.sub, sessionId: claims.sid };
    next();
  } catch {
    next(new HttpError(401, "Unauthorized", "UNAUTHORIZED"));
  }
};
