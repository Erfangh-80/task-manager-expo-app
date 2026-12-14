import { apiRequest } from "../../../lib/api-client";
import type {
  LoginInput,
  LoginResponse,
  PasswordChangeInput,
  PasswordResetConfirmInput,
  PasswordResetRequestInput,
  PasswordResetRequestResponse,
  RefreshResponse,
  RegisterInput,
  RegisterResponse,
} from "../types";

type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export const authApi = {
  register(input: RegisterInput): Promise<RegisterResponse> {
    return apiRequest<RegisterResponse>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  login(input: LoginInput): Promise<LoginResponse> {
    return apiRequest<LoginResponse>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  refresh(refreshToken: string): Promise<RefreshResponse> {
    return apiRequest<RefreshResponse>("/api/v1/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refreshToken }),
    });
  },

  logout(accessToken: string): Promise<void> {
    return apiRequest<void>("/api/v1/auth/logout", {
      method: "POST",
      accessToken,
    });
  },

  changePassword(
    input: PasswordChangeInput,
    requestWithAuth: AuthenticatedRequest,
  ): Promise<void> {
    return requestWithAuth<void>("/api/v1/auth/password/change", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  requestPasswordReset(
    input: PasswordResetRequestInput,
  ): Promise<PasswordResetRequestResponse> {
    return apiRequest<PasswordResetRequestResponse>(
      "/api/v1/auth/password/reset/request",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  },

  confirmPasswordReset(input: PasswordResetConfirmInput): Promise<void> {
    return apiRequest<void>("/api/v1/auth/password/reset/confirm", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
};
