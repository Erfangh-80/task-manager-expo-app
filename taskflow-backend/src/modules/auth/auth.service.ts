import crypto from "node:crypto";

import { env } from "../../config/env";
import { prisma } from "../../db/prisma";
import type { User, UserSession } from "../../generated/prisma/client";
import { signAccessToken } from "./access-token";
import type { AuthAudit } from "./auth.audit";
import { createConsoleAuthAudit } from "./auth.audit";
import {
  createRefreshToken,
  createSession,
  createUser,
  findRefreshTokenByHash,
  findUserByEmail,
  findUserById,
  lockAuthOperation,
  lockRefreshTokenByHash,
  lockSession,
  lockSessionAndUser,
  lockUserForUpdate,
  lockUserSessions,
  markReuseDetected,
  markTokenRotated,
  revokeExpiredStateActiveTokens,
  revokeOtherSessionsAndTokens,
  revokeSession,
  revokeSessionTokens,
  revokeToken,
  touchSession,
  updatePasswordHashIfUnchanged,
} from "./auth.repository";
import type {
  LoginInput,
  PasswordChangeInput,
  RegisterInput,
} from "./auth.schemas";
import type { RequestMetadata } from "./auth.types";
import {
  DUMMY_PASSWORD_HASH,
  createPasswordService,
  type PasswordService,
} from "./password";
import {
  generateRawToken,
  generateTokenFamilyId,
  hashRefreshToken,
} from "./refresh-token";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthServiceDependencies {
  password?: PasswordService;
  audit?: AuthAudit;
}

export interface LoginSuccess {
  kind: "success";
  user: User;
  session: UserSession;
  refreshToken: string;
  accessToken: string;
}

export type LoginOutcome = LoginSuccess | { kind: "invalid" };

export type RefreshOutcome =
  | { kind: "rotated"; accessToken: string; refreshToken: string }
  | { kind: "invalid" }
  | { kind: "reuse" };

export type PasswordChangeOutcome =
  | { kind: "changed" }
  | { kind: "invalidCurrentPassword" }
  | { kind: "unauthorized" };

export interface AuthService {
  register(input: RegisterInput): Promise<User>;
  getCurrentUser(userId: string): Promise<User | null>;
  login(input: LoginInput & RequestMetadata): Promise<LoginOutcome>;
  refresh(rawToken: string, metadata: RequestMetadata): Promise<RefreshOutcome>;
  logout(userId: string, sessionId: string): Promise<void>;
  changePassword(
    userId: string,
    sessionId: string,
    input: PasswordChangeInput,
  ): Promise<PasswordChangeOutcome>;
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const candidate = error as { code?: unknown; meta?: { code?: unknown } };

  return (
    candidate.code === "P2002" ||
    candidate.code === "23505" ||
    candidate.meta?.code === "23505"
  );
}

export function createAuthService(
  dependencies: AuthServiceDependencies = {},
): AuthService {
  const password = dependencies.password ?? createPasswordService();
  const audit = dependencies.audit ?? createConsoleAuthAudit();

  return {
    async register(input) {
      const passwordHash = await password.hash(input.password);

      try {
        return await createUser({
          email: input.email.toLowerCase(),
          passwordHash,
          displayName: input.displayName,
          timezone: input.timezone ?? "Asia/Tehran",
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new DuplicateEmailError();
        }

        throw error;
      }
    },

    async getCurrentUser(userId) {
      return findUserById(userId);
    },

    async login(input) {
      const email = input.email.toLowerCase();
      const user = await findUserByEmail(email);

      if (!user) {
        await password.verify(DUMMY_PASSWORD_HASH, input.password);
        return { kind: "invalid" };
      }

      const verified = await password.verify(user.passwordHash, input.password);

      if (!verified) {
        return { kind: "invalid" };
      }

      if (!user.isActive) {
        return { kind: "invalid" };
      }

      const shouldRehash = password.needsRehash(user.passwordHash);
      const nextHash = shouldRehash ? await password.hash(input.password) : null;

      const device = input.device;

      const outcome = await prisma.$transaction(async (tx) => {
        await lockAuthOperation(tx, user.id);
        const locked = await lockUserForUpdate(tx, user.id);

        if (!locked || !locked.isActive) {
          return { kind: "invalid" as const };
        }

        if (locked.passwordHash !== user.passwordHash) {
          return { kind: "invalid" as const };
        }

        if (nextHash) {
          await updatePasswordHashIfUnchanged(
            tx,
            user.id,
            locked.passwordHash,
            nextHash,
          );
        }

        const now = new Date();
        const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
        const session = await createSession(tx, {
          userId: user.id,
          expiresAt,
          deviceId: device?.deviceId,
          deviceLabel: device?.label,
          platform: device?.platform,
          appVersion: device?.appVersion,
          userAgent: input.userAgent,
          ip: input.ip,
        });

        const rawToken = generateRawToken();
        const tokenFamilyId = generateTokenFamilyId();

        await createRefreshToken(tx, {
          id: crypto.randomUUID(),
          sessionId: session.id,
          userId: user.id,
          tokenHash: hashRefreshToken(rawToken, env.AUTH_REFRESH_TOKEN_SECRET),
          tokenFamilyId,
          parentTokenId: null,
          expiresAt: session.expiresAt,
          issuedIp: input.ip,
          issuedUserAgent: input.userAgent,
        });

        return { kind: "success" as const, session, refreshToken: rawToken };
      });

      if (outcome.kind === "invalid") {
        return outcome;
      }

      return {
        kind: "success",
        user,
        session: outcome.session,
        refreshToken: outcome.refreshToken,
        accessToken: signAccessToken({ userId: user.id, sessionId: outcome.session.id }),
      };
    },

    async refresh(rawToken, metadata) {
      const tokenHash = hashRefreshToken(rawToken, env.AUTH_REFRESH_TOKEN_SECRET);
      const discovery = await findRefreshTokenByHash(tokenHash);

      if (!discovery) {
        return { kind: "invalid" };
      }

      const outcome = await prisma.$transaction(async (tx) => {
        await lockAuthOperation(tx, discovery.userId);
        const locked = await lockSessionAndUser(
          tx,
          discovery.sessionId,
          discovery.userId,
        );

        if (!locked) {
          return { kind: "invalid" as const };
        }

        const token = await lockRefreshTokenByHash(tx, tokenHash);

        if (!token) {
          return { kind: "invalid" as const };
        }

        if (
          token.sessionId !== locked.session.id ||
          token.userId !== locked.session.userId
        ) {
          return { kind: "invalid" as const };
        }

        const now = new Date();

        if (locked.session.revokedAt) {
          return { kind: "invalid" as const };
        }

        if (locked.session.expiresAt.getTime() <= now.getTime()) {
          await revokeExpiredStateActiveTokens(tx, locked.session.id);
          return { kind: "invalid" as const };
        }

        if (!locked.isActive) {
          return { kind: "invalid" as const };
        }

        if (token.expiresAt.getTime() <= now.getTime()) {
          await revokeToken(tx, token.id, "EXPIRED");
          return { kind: "invalid" as const };
        }

        if (token.usedAt || token.revokedAt || token.replacedByTokenId) {
          await markReuseDetected(tx, token.id);
          await revokeSessionTokens(tx, token.sessionId, "REUSE_DETECTED");
          await revokeSession(tx, token.sessionId, "REUSE_DETECTED");

          return {
            kind: "reuse" as const,
            userId: token.userId,
            sessionId: token.sessionId,
            tokenFamilyId: token.tokenFamilyId,
          };
        }

        await revokeExpiredStateActiveTokens(tx, token.sessionId, token.id);

        const replacementId = crypto.randomUUID();
        const replacementRaw = generateRawToken();

        const rotated = await markTokenRotated(tx, token.id, replacementId);

        if (rotated !== 1) {
          return { kind: "invalid" as const };
        }

        await createRefreshToken(tx, {
          id: replacementId,
          sessionId: token.sessionId,
          userId: token.userId,
          tokenHash: hashRefreshToken(
            replacementRaw,
            env.AUTH_REFRESH_TOKEN_SECRET,
          ),
          tokenFamilyId: token.tokenFamilyId,
          parentTokenId: token.id,
          expiresAt: locked.session.expiresAt,
          issuedIp: metadata.ip,
          issuedUserAgent: metadata.userAgent,
        });

        await touchSession(tx, token.sessionId, metadata);

        return {
          kind: "rotated" as const,
          sessionId: token.sessionId,
          userId: token.userId,
          refreshToken: replacementRaw,
        };
      });

      if (outcome.kind === "reuse") {
        audit.refreshReuseDetected({
          userId: outcome.userId,
          sessionId: outcome.sessionId,
          tokenFamilyId: outcome.tokenFamilyId,
        });
        return { kind: "reuse" };
      }

      if (outcome.kind === "invalid") {
        return outcome;
      }

      return {
        kind: "rotated",
        accessToken: signAccessToken({
          userId: outcome.userId,
          sessionId: outcome.sessionId,
        }),
        refreshToken: outcome.refreshToken,
      };
    },

    async logout(userId, sessionId) {
      await prisma.$transaction(async (tx) => {
        const session = await lockSession(tx, sessionId, userId);

        if (!session) {
          return;
        }

        await revokeSession(tx, sessionId, "LOGOUT");
        await revokeSessionTokens(tx, sessionId, "LOGOUT");
      });
    },

    async changePassword(userId, sessionId, input) {
      const user = await findUserById(userId);

      if (!user) {
        return { kind: "unauthorized" };
      }

      const verifiedPasswordHash = user.passwordHash;
      const currentPasswordMatches = await password.verify(
        verifiedPasswordHash,
        input.currentPassword,
      );

      if (!currentPasswordMatches) {
        return { kind: "invalidCurrentPassword" };
      }

      const newPasswordHash = await password.hash(input.newPassword);

      return prisma.$transaction(
        async (tx): Promise<PasswordChangeOutcome> => {
          await lockAuthOperation(tx, userId);

          const sessions = await lockUserSessions(tx, userId);

          if (!sessions.some((session) => session.id === sessionId)) {
            return { kind: "unauthorized" };
          }

          const lockedUser = await lockUserForUpdate(tx, userId);

          if (!lockedUser) {
            return { kind: "unauthorized" };
          }

          if (lockedUser.passwordHash !== verifiedPasswordHash) {
            return { kind: "invalidCurrentPassword" };
          }

          const updated = await updatePasswordHashIfUnchanged(
            tx,
            userId,
            verifiedPasswordHash,
            newPasswordHash,
          );

          if (updated !== 1) {
            return { kind: "invalidCurrentPassword" };
          }

          await revokeOtherSessionsAndTokens(tx, userId, sessionId);

          return { kind: "changed" };
        },
        { isolationLevel: "ReadCommitted" },
      );
    },
  };
}

export class DuplicateEmailError extends Error {
  constructor() {
    super("Email is already registered");
    this.name = "DuplicateEmailError";
  }
}

export const authService = createAuthService();
