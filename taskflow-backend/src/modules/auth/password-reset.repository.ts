import crypto from "node:crypto";

import { prisma } from "../../db/prisma";
import {
  findUserByEmail,
  lockAuthOperation,
  lockUserForUpdate,
  lockUserSessions,
  updatePasswordHashIfUnchanged,
} from "./auth.repository";

export interface PasswordResetAccount {
  id: string;
  email: string;
  displayName: string;
  isActive: boolean;
}

export interface PasswordResetTokenRecord {
  userId: string;
  expiresAt: Date;
  usedAt: Date | null;
  invalidatedAt: Date | null;
}

export interface IssuePasswordResetTokenInput {
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  now: Date;
}

export interface CompletePasswordResetInput {
  userId: string;
  tokenHash: string;
  newPasswordHash: string;
  now: Date;
}

export interface PasswordRecoveryRepository {
  findUserByEmail(emailLower: string): Promise<PasswordResetAccount | null>;
  findPasswordResetTokenByHash(
    tokenHash: string,
  ): Promise<PasswordResetTokenRecord | null>;
  issuePasswordResetToken(input: IssuePasswordResetTokenInput): Promise<boolean>;
  completePasswordReset(input: CompletePasswordResetInput): Promise<boolean>;
}

class PasswordHashUpdateRaceError extends Error {}

/**
 * Auth-operation lock order is shared with login/refresh/password change:
 * advisory lock first, then session rows, then the user row. Token state,
 * password mutation, and session/refresh revocation all remain transactional.
 */
export const passwordRecoveryRepository: PasswordRecoveryRepository = {
  findUserByEmail,

  async findPasswordResetTokenByHash(tokenHash) {
    return prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        userId: true,
        expiresAt: true,
        usedAt: true,
        invalidatedAt: true,
      },
    });
  },

  async issuePasswordResetToken(input) {
    return prisma.$transaction(
      async (tx) => {
        await lockAuthOperation(tx, input.userId);
        const user = await lockUserForUpdate(tx, input.userId);

        if (!user || !user.isActive) {
          return false;
        }

        await tx.passwordResetToken.updateMany({
          where: {
            userId: input.userId,
            usedAt: null,
            invalidatedAt: null,
          },
          data: { invalidatedAt: input.now },
        });

        await tx.passwordResetToken.create({
          data: {
            id: crypto.randomUUID(),
            userId: input.userId,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
          },
        });

        return true;
      },
      { isolationLevel: "ReadCommitted" },
    );
  },

  async completePasswordReset(input) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          await lockAuthOperation(tx, input.userId);
          await lockUserSessions(tx, input.userId);

          const user = await lockUserForUpdate(tx, input.userId);

          if (!user || !user.isActive) {
            return false;
          }

          const token = await tx.passwordResetToken.findUnique({
            where: { tokenHash: input.tokenHash },
          });

          if (
            !token ||
            token.userId !== input.userId ||
            token.usedAt !== null ||
            token.invalidatedAt !== null ||
            token.expiresAt.getTime() <= input.now.getTime()
          ) {
            return false;
          }

          const consumed = await tx.passwordResetToken.updateMany({
            where: {
              id: token.id,
              userId: input.userId,
              tokenHash: input.tokenHash,
              usedAt: null,
              invalidatedAt: null,
              expiresAt: { gt: input.now },
            },
            data: { usedAt: input.now },
          });

          if (consumed.count !== 1) {
            return false;
          }

          const passwordUpdated = await updatePasswordHashIfUnchanged(
            tx,
            input.userId,
            user.passwordHash,
            input.newPasswordHash,
          );

          if (passwordUpdated !== 1) {
            // A false return would commit the token consumption. Throw so the
            // transaction rolls the token back before reporting a generic miss.
            throw new PasswordHashUpdateRaceError();
          }

          await tx.passwordResetToken.updateMany({
            where: {
              userId: input.userId,
              usedAt: null,
              invalidatedAt: null,
            },
            data: { invalidatedAt: input.now },
          });

          await tx.userSession.updateMany({
            where: { userId: input.userId, revokedAt: null },
            data: {
              revokedAt: input.now,
              revokedReason: "PASSWORD_RESET",
            },
          });

          await tx.refreshToken.updateMany({
            where: {
              userId: input.userId,
              revokedAt: null,
              usedAt: null,
              replacedByTokenId: null,
            },
            data: {
              revokedAt: input.now,
              revokedReason: "PASSWORD_RESET",
            },
          });

          return true;
        },
        { isolationLevel: "ReadCommitted" },
      );
    } catch (error) {
      if (error instanceof PasswordHashUpdateRaceError) {
        return false;
      }

      throw error;
    }
  },
};
