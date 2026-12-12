import { apiRequest } from "../../../lib/api-client";
import type {
  LoginInput,
  LoginResponse,
  RefreshResponse,
  RegisterInput,
  RegisterResponse,
} from "../types";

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
};
