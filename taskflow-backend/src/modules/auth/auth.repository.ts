import { prisma } from "../../db/prisma";
import type {
  Prisma,
  RefreshToken,
  RefreshTokenRevokedReason,
  SessionRevokedReason,
  User,
  UserSession,
} from "../../generated/prisma/client";

export interface LockedUser {
  id: string;
  passwordHash: string;
  isActive: boolean;
}

export interface LockedSession {
  id: string;
  userId: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

/**
 * Serializes authentication operations that can create or invalidate refresh
 * capability for one user. The transaction-scoped lock is always acquired
 * before session or user row locks.
 */
export async function lockAuthOperation(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  // The advisory-lock function returns PostgreSQL `void`, which Prisma's pg
  // adapter cannot deserialize. Test its nullness so the query returns a
  // supported boolean while still evaluating the transaction-scoped lock.
  await tx.$queryRaw`
    SELECT pg_advisory_xact_lock(hashtextextended(${userId}::uuid::text, 0)) IS NULL
  `;
}

export async function lockUserSessions(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<LockedSession[]> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; user_id: string; expires_at: Date; revoked_at: Date | null }>
  >`
    SELECT id, user_id, expires_at, revoked_at
    FROM user_sessions
    WHERE user_id = ${userId}::uuid
    ORDER BY id ASC
    FOR UPDATE
  `;

  return rows.map((row) => ({
    id: row.id,
    userId: row.user_id,
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
  }));
}

export interface LockedRefreshToken {
  id: string;
  sessionId: string;
  userId: string;
  tokenFamilyId: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
}

export interface CreateSessionInput {
  userId: string;
  expiresAt: Date;
  deviceId?: string;
  deviceLabel?: string;
  platform?: string;
  appVersion?: string;
  userAgent: string | null;
  ip: string | null;
}

export interface CreateRefreshTokenInput {
  id: string;
  sessionId: string;
  userId: string;
  tokenHash: string;
  tokenFamilyId: string;
  parentTokenId: string | null;
  expiresAt: Date;
  issuedIp: string | null;
  issuedUserAgent: string | null;
}

export async function createUser(input: {
  email: string;
  passwordHash: string;
  displayName: string;
  timezone: string;
}): Promise<User> {
  return prisma.user.create({ data: input });
}

export async function findUserByEmail(emailLower: string): Promise<User | null> {
  const rows = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM users WHERE lower(email) = ${emailLower} LIMIT 1
  `;
  const id = rows[0]?.id;

  return id ? prisma.user.findUnique({ where: { id } }) : null;
}

export async function findUserById(userId: string): Promise<User | null> {
  return prisma.user.findUnique({ where: { id: userId } });
}

export async function lockUserForUpdate(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<LockedUser | null> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; password_hash: string; is_active: boolean }>
  >`
    SELECT id, password_hash, is_active
    FROM users
    WHERE id = ${userId}::uuid
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row) {
    return null;
  }

  return { id: row.id, passwordHash: row.password_hash, isActive: row.is_active };
}

export async function updatePasswordHashIfUnchanged(
  tx: Prisma.TransactionClient,
  userId: string,
  expectedHash: string,
  nextHash: string,
): Promise<number> {
  const result = await tx.user.updateMany({
    where: { id: userId, passwordHash: expectedHash },
    data: { passwordHash: nextHash },
  });

  return result.count;
}

export async function createSession(
  tx: Prisma.TransactionClient,
  input: CreateSessionInput,
): Promise<UserSession> {
  return tx.userSession.create({
    data: {
      userId: input.userId,
      expiresAt: input.expiresAt,
      lastSeenAt: new Date(),
      deviceId: input.deviceId,
      deviceLabel: input.deviceLabel,
      platform: input.platform,
      appVersion: input.appVersion,
      userAgent: input.userAgent,
      ipFirstSeen: input.ip,
      ipLastSeen: input.ip,
    },
  });
}

export async function lockSessionAndUser(
  tx: Prisma.TransactionClient,
  sessionId: string,
  expectedUserId: string,
): Promise<{ session: LockedSession; isActive: boolean } | null> {
  const sessions = await tx.$queryRaw<
    Array<{ id: string; user_id: string; expires_at: Date; revoked_at: Date | null }>
  >`
    SELECT id, user_id, expires_at, revoked_at
    FROM user_sessions
    WHERE id = ${sessionId}::uuid
    FOR UPDATE
  `;
  const session = sessions[0];

  if (!session || session.user_id !== expectedUserId) {
    return null;
  }

  const users = await tx.$queryRaw<Array<{ id: string; is_active: boolean }>>`
    SELECT id, is_active FROM users WHERE id = ${expectedUserId}::uuid FOR UPDATE
  `;
  const user = users[0];

  if (!user) {
    return null;
  }

  return {
    session: {
      id: session.id,
      userId: session.user_id,
      expiresAt: new Date(session.expires_at),
      revokedAt: session.revoked_at ? new Date(session.revoked_at) : null,
    },
    isActive: user.is_active,
  };
}

export async function lockSession(
  tx: Prisma.TransactionClient,
  sessionId: string,
  userId: string,
): Promise<LockedSession | null> {
  const rows = await tx.$queryRaw<
    Array<{ id: string; user_id: string; expires_at: Date; revoked_at: Date | null }>
  >`
    SELECT id, user_id, expires_at, revoked_at
    FROM user_sessions
    WHERE id = ${sessionId}::uuid AND user_id = ${userId}::uuid
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    userId: row.user_id,
    expiresAt: new Date(row.expires_at),
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
  };
}

export async function findRefreshTokenByHash(tokenHash: string): Promise<RefreshToken | null> {
  return prisma.refreshToken.findUnique({ where: { tokenHash } });
}

export async function lockRefreshTokenByHash(
  tx: Prisma.TransactionClient,
  tokenHash: string,
): Promise<LockedRefreshToken | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      session_id: string;
      user_id: string;
      token_family_id: string;
      expires_at: Date;
      used_at: Date | null;
      revoked_at: Date | null;
      replaced_by_token_id: string | null;
    }>
  >`
    SELECT id, session_id, user_id, token_family_id, expires_at,
           used_at, revoked_at, replaced_by_token_id
    FROM refresh_tokens
    WHERE token_hash = ${tokenHash}
    FOR UPDATE
  `;
  const row = rows[0];

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    sessionId: row.session_id,
    userId: row.user_id,
    tokenFamilyId: row.token_family_id,
    expiresAt: new Date(row.expires_at),
    usedAt: row.used_at ? new Date(row.used_at) : null,
    revokedAt: row.revoked_at ? new Date(row.revoked_at) : null,
    replacedByTokenId: row.replaced_by_token_id,
  };
}

export async function markTokenRotated(
  tx: Prisma.TransactionClient,
  tokenId: string,
  replacementId: string,
): Promise<number> {
  const result = await tx.refreshToken.updateMany({
    where: {
      id: tokenId,
      usedAt: null,
      revokedAt: null,
      replacedByTokenId: null,
    },
    data: { usedAt: new Date(), replacedByTokenId: replacementId },
  });

  return result.count;
}

export async function createRefreshToken(
  tx: Prisma.TransactionClient,
  input: CreateRefreshTokenInput,
): Promise<RefreshToken> {
  return tx.refreshToken.create({
    data: {
      id: input.id,
      sessionId: input.sessionId,
      userId: input.userId,
      tokenHash: input.tokenHash,
      tokenFamilyId: input.tokenFamilyId,
      parentTokenId: input.parentTokenId,
      expiresAt: input.expiresAt,
      issuedIp: input.issuedIp,
      issuedUserAgent: input.issuedUserAgent,
    },
  });
}

export async function markReuseDetected(
  tx: Prisma.TransactionClient,
  tokenId: string,
): Promise<void> {
  await tx.refreshToken.updateMany({
    where: { id: tokenId },
    data: { reuseDetectedAt: new Date() },
  });
}

export async function revokeToken(
  tx: Prisma.TransactionClient,
  tokenId: string,
  reason: RefreshTokenRevokedReason,
): Promise<void> {
  await tx.refreshToken.updateMany({
    where: { id: tokenId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

export async function revokeSessionTokens(
  tx: Prisma.TransactionClient,
  sessionId: string,
  reason: RefreshTokenRevokedReason,
): Promise<void> {
  await tx.refreshToken.updateMany({
    where: { sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

export async function revokeOtherSessionsAndTokens(
  tx: Prisma.TransactionClient,
  userId: string,
  currentSessionId: string,
  revokedAt = new Date(),
): Promise<void> {
  await tx.userSession.updateMany({
    where: {
      userId,
      id: { not: currentSessionId },
      revokedAt: null,
    },
    data: {
      revokedAt,
      revokedReason: "PASSWORD_CHANGE",
    },
  });

  await tx.refreshToken.updateMany({
    where: {
      userId,
      sessionId: { not: currentSessionId },
      revokedAt: null,
      usedAt: null,
      replacedByTokenId: null,
    },
    data: {
      revokedAt,
      revokedReason: "PASSWORD_CHANGE",
    },
  });
}

export async function revokeSession(
  tx: Prisma.TransactionClient,
  sessionId: string,
  reason: SessionRevokedReason,
): Promise<void> {
  await tx.userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
}

export async function revokeExpiredStateActiveTokens(
  tx: Prisma.TransactionClient,
  sessionId: string,
  excludeTokenId?: string,
): Promise<void> {
  if (excludeTokenId) {
    await tx.$executeRaw`
      UPDATE refresh_tokens
      SET revoked_at = now(), revoked_reason = 'EXPIRED'
      WHERE session_id = ${sessionId}::uuid
        AND revoked_at IS NULL
        AND used_at IS NULL
        AND replaced_by_token_id IS NULL
        AND expires_at <= now()
        AND id <> ${excludeTokenId}::uuid
    `;
    return;
  }

  await tx.$executeRaw`
    UPDATE refresh_tokens
    SET revoked_at = now(), revoked_reason = 'EXPIRED'
    WHERE session_id = ${sessionId}::uuid
      AND revoked_at IS NULL
      AND used_at IS NULL
      AND replaced_by_token_id IS NULL
      AND expires_at <= now()
  `;
}

export async function touchSession(
  tx: Prisma.TransactionClient,
  sessionId: string,
  metadata: { ip: string | null; userAgent: string | null },
): Promise<void> {
  await tx.userSession.updateMany({
    where: { id: sessionId },
    data: {
      lastSeenAt: new Date(),
      ipLastSeen: metadata.ip,
      ...(metadata.userAgent ? { userAgent: metadata.userAgent } : {}),
    },
  });
}
