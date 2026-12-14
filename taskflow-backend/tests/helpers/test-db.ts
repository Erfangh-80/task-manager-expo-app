import { prisma } from "../../src/db/prisma";
import { createPasswordService } from "../../src/modules/auth/password";
import {
  assertTestDatabaseIdentity,
  assertTestDatabaseUrlMatches,
  parseTestDatabaseUrl,
  resolveTestDatabaseUrl,
  type TestDatabaseIdentity,
} from "../setup/test-database-url";

const passwordService = createPasswordService();

export { prisma };

export async function resetDatabase(): Promise<void> {
  const testDatabaseUrl = resolveTestDatabaseUrl();
  const prismaDatabaseUrl = process.env.DATABASE_URL;

  if (!prismaDatabaseUrl) {
    throw new Error(
      "Refusing to reset the database because DATABASE_URL is not configured for tests.",
    );
  }

  const target = parseTestDatabaseUrl(testDatabaseUrl);
  assertTestDatabaseUrlMatches(prismaDatabaseUrl, testDatabaseUrl);

  const identities = await prisma.$queryRawUnsafe<TestDatabaseIdentity[]>(
    "SELECT current_database() AS \"databaseName\", " +
      "current_user AS \"username\", " +
      "current_schema() AS \"schemaName\", " +
      "inet_server_addr()::text AS \"serverAddress\"",
  );
  const identity = identities[0];

  if (!identity) {
    throw new Error(
      "Refusing to reset the database because PostgreSQL did not return its identity.",
    );
  }

  assertTestDatabaseIdentity(target, identity);

  await prisma.$executeRawUnsafe(
    "TRUNCATE TABLE notification_inbox_items, notification_preferences, task_categories, tasks, categories, password_reset_tokens, refresh_tokens, user_sessions, users RESTART IDENTITY CASCADE",
  );
}

export async function createTestUser(input: {
  email: string;
  password?: string;
  displayName?: string;
  timezone?: string;
  isActive?: boolean;
}) {
  const password = input.password ?? "correct horse battery";
  const passwordHash = await passwordService.hash(password);

  return prisma.user.create({
    data: {
      email: input.email.toLowerCase(),
      passwordHash,
      displayName: input.displayName ?? "Test User",
      timezone: input.timezone ?? "Asia/Tehran",
      isActive: input.isActive ?? true,
    },
  });
}

export async function setUserActive(userId: string, isActive: boolean): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { isActive } });
}

export async function closeDatabase(): Promise<void> {
  await prisma.$disconnect();
}
