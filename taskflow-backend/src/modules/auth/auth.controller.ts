import type { Request, RequestHandler } from "express";

import { HttpError } from "../../shared/http-error";
import { toSessionDto, toUserDto } from "./auth.mappers";
import {
  loginSchema,
  logoutRequestSchema,
  passwordChangeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  refreshRequestSchema,
  registerSchema,
} from "./auth.schemas";
import {
  authService,
  DuplicateEmailError,
  type AuthService,
} from "./auth.service";
import type { CurrentUserResponse } from "./auth.types";

const PASSWORD_RESET_REQUEST_MESSAGE =
  "If an account exists for that email address, a reset link will be sent.";

function requestMetadata(request: Request): {
  ip: string | null;
  userAgent: string | null;
} {
  return {
    ip: request.ip ?? null,
    userAgent: request.get("user-agent") ?? null,
  };
}

export function createAuthController(service: AuthService = authService) {
  const register: RequestHandler = async (request, response) => {
    const input = registerSchema.parse(request.body);

    try {
      const user = await service.register(input);
      response.status(201).json({ user: toUserDto(user) });
    } catch (error) {
      if (error instanceof DuplicateEmailError) {
        throw new HttpError(409, "Email is already registered", "EMAIL_TAKEN");
      }

      throw error;
    }
  };

  const currentUser: RequestHandler = async (request, response) => {
    const auth = request.auth;

    if (!auth) {
      throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
    }

    const user = await service.getCurrentUser(auth.userId);

    if (!user) {
      throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
    }

    const result: CurrentUserResponse = { user: toUserDto(user) };
    response.status(200).json(result);
  };

  const login: RequestHandler = async (request, response) => {
    const input = loginSchema.parse(request.body);
    const result = await service.login({ ...input, ...requestMetadata(request) });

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

  const refresh: RequestHandler = async (request, response) => {
    const body = refreshRequestSchema.parse(request.body);
    const rawToken = body.refreshToken;

    if (typeof rawToken !== "string" || rawToken.length === 0) {
      throw new HttpError(401, "Invalid refresh token", "INVALID_REFRESH_TOKEN");
    }

    const result = await service.refresh(rawToken, requestMetadata(request));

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

  const logout: RequestHandler = async (request, response) => {
    logoutRequestSchema.parse(request.body);
    const auth = request.auth;

    if (!auth) {
      throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
    }

    await service.logout(auth.userId, auth.sessionId);
    response.status(204).send();
  };

  const changePassword: RequestHandler = async (request, response) => {
    const input = passwordChangeSchema.parse(request.body);
    const auth = request.auth;

    if (!auth) {
      throw new HttpError(401, "Unauthorized", "UNAUTHORIZED");
    }

    const outcome = await service.changePassword(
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

  const requestPasswordReset: RequestHandler = async (request, response) => {
    const input = passwordResetRequestSchema.parse(request.body);
    void Promise.resolve()
      .then(() => service.requestPasswordReset(input))
      .catch(() => undefined);
    response.status(202).json({ message: PASSWORD_RESET_REQUEST_MESSAGE });
  };

  const confirmPasswordReset: RequestHandler = async (request, response) => {
    const input = passwordResetConfirmSchema.parse(request.body);
    const outcome = await service.confirmPasswordReset(input);

    if (outcome.kind === "invalidToken") {
      throw new HttpError(
        400,
        "Password reset link is invalid or expired",
        "INVALID_PASSWORD_RESET_TOKEN",
      );
    }

    response.status(204).send();
  };

  return {
    register,
    currentUser,
    login,
    refresh,
    logout,
    changePassword,
    requestPasswordReset,
    confirmPasswordReset,
  };
}

const defaultController = createAuthController();

export const {
  register,
  currentUser,
  login,
  refresh,
  logout,
  changePassword,
  requestPasswordReset,
  confirmPasswordReset,
} = defaultController;
