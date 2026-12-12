import { ApiError } from "../../lib/api-client";
import type { MessageKey } from "../../i18n";

export function authErrorKey(error: unknown): MessageKey {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "INVALID_CREDENTIALS":
        return "auth.errors.invalidCredentials";
      case "EMAIL_TAKEN":
        return "auth.errors.emailTaken";
      case "VALIDATION_ERROR":
        return "auth.errors.validation";
      case "INVALID_REFRESH_TOKEN":
      case "SESSION_COMPROMISED":
      case "UNAUTHORIZED":
        return "auth.errors.sessionExpired";
      default:
        return "auth.errors.generic";
    }
  }

  if (error instanceof TypeError) {
    return "auth.errors.network";
  }

  return "auth.errors.generic";
}
