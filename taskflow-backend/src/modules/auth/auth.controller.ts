import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import { toSessionDto, toUserDto } from "./auth.mappers";
import {
  loginSchema,
  logoutRequestSchema,
  passwordChangeSchema,
  refreshRequestSchema,
  registerSchema,
} from "./auth.schemas";
import { DuplicateEmailError, authService } from "./auth.service";
import type { CurrentUserResponse } from "./auth.types";

function requestMetadata(request: Request): {
  ip: string | null;
  userAgent: string | null;
} {
  return {
    ip: request.ip ?? null,
    userAgent: request.get("user-agent") ?? null,
  };
}

export const register: RequestHandler = async (request, response) => {
  const input = registerSchema.parse(request.body);

  try {
    const user = await authService.register(input);
    response.status(201).json({ user: toUserDto(user) });
  } catch (error) {
    if (error instanceof DuplicateEmailError) {
      throw new HttpError(409, "Email is already registered", "EMAIL_TAKEN");
    }

    throw error;
  }
};

export const currentUser: RequestHandler = async (request, response) => {
  const auth = request.auth;

  if (!auth) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  const user = await authService.getCurrentUser(auth.userId);

  if (!user) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  const result: CurrentUserResponse = { user: toUserDto(user) };
  response.status(200).json(result);
};

export const login: RequestHandler = async (request, response) => {
  const input = loginSchema.parse(request.body);
  const result = await authService.login({ ...input, ...requestMetadata(request) });

  if (result.kind === "invalid") {
    throw new HttpError(401, "Invalid email or password", "INVALID_CREDENTIALS");
  }

  response.status(200).json({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
    session: toSessionDto(result.session),
    user: toUserDto(result.user),
  });
};

export const refresh: RequestHandler = async (request, response) => {
  const body = refreshRequestSchema.parse(request.body);
  const rawToken = body.refreshToken;

  if (typeof rawToken !== "string" || rawToken.length === 0) {
    throw new HttpError(401, "Invalid refresh token", "INVALID_REFRESH_TOKEN");
  }

  const result = await authService.refresh(rawToken, requestMetadata(request));

  if (result.kind === "invalid") {
    throw new HttpError(401, "Invalid refresh token", "INVALID_REFRESH_TOKEN");
  }

  if (result.kind === "reuse") {
    throw new HttpError(401, "Session compromised", "SESSION_COMPROMISED");
  }

  response.status(200).json({
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
  });
};

export const logout: RequestHandler = async (request, response) => {
  logoutRequestSchema.parse(request.body);
  const auth = request.auth;

  if (!auth) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  await authService.logout(auth.userId, auth.sessionId);
  response.status(204).send();
};

export const changePassword: RequestHandler = async (request, response) => {
  const input = passwordChangeSchema.parse(request.body);
  const auth = request.auth;

  if (!auth) {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  const outcome = await authService.changePassword(
    auth.userId,
    auth.sessionId,
    input,
  );

  if (outcome.kind === "unauthorized") {
    throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
  }

  if (outcome.kind === "invalidCurrentPassword") {
    throw new HttpError(
      400,
      "Current password is incorrect",
      "INVALID_CURRENT_PASSWORD",
    );
  }

  response.status(204).send();
};
