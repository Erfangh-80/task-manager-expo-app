import { Router } from "express";

import { createAuthRateLimit } from "../../middleware/auth-rate-limit";
import { requireAuth } from "../../middleware/require-auth";
import type { AuthService } from "./auth.service";
import {
  changePassword,
  confirmPasswordReset,
  createAuthController,
  currentUser,
  login,
  logout,
  refresh,
  register,
  requestPasswordReset,
} from "./auth.controller";

export function createAuthRouter(service?: AuthService) {
  const router = Router();
  const controller = service
    ? createAuthController(service)
    : {
        register,
        currentUser,
        login,
        refresh,
        logout,
        changePassword,
        requestPasswordReset,
        confirmPasswordReset,
      };

  // Limits are per client IP and route so a login burst does not consume the
  // registration, refresh, recovery, or logout allowance. No account-level
  // lockout is used.
  const registerRateLimit = createAuthRateLimit();
  const loginRateLimit = createAuthRateLimit();
  const refreshRateLimit = createAuthRateLimit();
  const logoutRateLimit = createAuthRateLimit();
  const passwordChangeRateLimit = createAuthRateLimit();
  const passwordResetRequestRateLimit = createAuthRateLimit();
  const passwordResetConfirmRateLimit = createAuthRateLimit();

  router.get("/me", requireAuth, controller.currentUser);
  router.post("/register", registerRateLimit, controller.register);
  router.post("/login", loginRateLimit, controller.login);
  router.post("/refresh", refreshRateLimit, controller.refresh);
  router.post("/logout", requireAuth, logoutRateLimit, controller.logout);
  router.post(
    "/password/change",
    requireAuth,
    passwordChangeRateLimit,
    controller.changePassword,
  );
  router.post(
    "/password/reset/request",
    passwordResetRequestRateLimit,
    controller.requestPasswordReset,
  );
  router.post(
    "/password/reset/confirm",
    passwordResetConfirmRateLimit,
    controller.confirmPasswordReset,
  );

  return router;
}

export const authRouter = createAuthRouter();
