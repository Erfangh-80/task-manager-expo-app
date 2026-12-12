import crypto from "node:crypto";

import { signAccessToken } from "../../src/modules/auth/access-token";
import { prisma } from "./test-db";

/**
 * Creates an Authorization header for a test user. Access-token validation is
 * stateless, so a synthetic session id is sufficient for category tests.
 */
export function authHeaderFor(userId: string): string {
  return `Bearer ${signAccessToken({
    userId,
    sessionId: crypto.randomUUID(),
  })}`;
}

export async function createTestCategory(input: {
  userId: string;
  name: string;
  color?: string | null;
  createdAt?: Date;
}) {
  return prisma.category.create({
    data: {
      userId: input.userId,
      name: input.name,
      color: input.color ?? null,
      ...(input.createdAt ? { createdAt: input.createdAt } : {}),
    },
  });
}
