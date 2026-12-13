import type { RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import { sessionActionBodySchema, sessionParamsSchema, listSessionsQuerySchema } from "./sessions.schemas";
import { sessionsService } from "./sessions.service";

function authContext(request: Parameters<RequestHandler>[0]): {
  userId: string;
  sessionId: string;
} {
  if (!request.auth) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  return request.auth;
}

export const listSessionsHandler: RequestHandler = async (request, response) => {
  const query = listSessionsQuerySchema.parse(request.query);
  const auth = authContext(request);
  const result = await sessionsService.listSessions(
    auth.userId,
    auth.sessionId,
    query,
  );

  response.status(200).json(result);
};

export const revokeSessionHandler: RequestHandler = async (request, response) => {
  sessionActionBodySchema.parse(request.body);
  const { sessionId } = sessionParamsSchema.parse(request.params);
  const auth = authContext(request);
  const result = await sessionsService.revokeSession(
    auth.userId,
    auth.sessionId,
    sessionId,
  );

  if (result.kind === "notFound") {
    throw new HttpError(404, "Session not found", "NOT_FOUND");
  }

  response.status(204).send();
};

export const revokeAllSessionsHandler: RequestHandler = async (request, response) => {
  sessionActionBodySchema.parse(request.body);
  const auth = authContext(request);
  const result = await sessionsService.revokeAllSessions(
    auth.userId,
    auth.sessionId,
  );

  response.status(200).json(result);
};
