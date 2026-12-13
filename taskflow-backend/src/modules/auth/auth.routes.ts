import { Router } from "express";

import { createAuthRateLimit } from "../../middleware/auth-rate-limit";
import { requireAuth } from "../../middleware/require-auth";
import {
  changePassword,
  currentUser,
  login,
  logout,
  refresh,
  register,
} from "./auth.controller";

export const authRouter = Router();

// Limits are per client IP and route so a login burst does not consume the
// registration, refresh, or logout allowance. No account-level lockout is used.
const registerRateLimit = createAuthRateLimit();
const loginRateLimit = createAuthRateLimit();
const refreshRateLimit = createAuthRateLimit();
const logoutRateLimit = createAuthRateLimit();
const passwordChangeRateLimit = createAuthRateLimit();

authRouter.get("/me", requireAuth, currentUser);
authRouter.post("/register", registerRateLimit, register);
authRouter.post("/login", loginRateLimit, login);
authRouter.post("/refresh", refreshRateLimit, refresh);
authRouter.post("/logout", requireAuth, logoutRateLimit, logout);
authRouter.post(
  "/password/change",
  requireAuth,
  passwordChangeRateLimit,
  changePassword,
);
