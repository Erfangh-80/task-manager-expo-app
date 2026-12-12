import { prisma } from "../../src/db/prisma";
import { createPasswordService } from "../../src/modules/auth/password";

const passwordService = createPasswordService();

export { prisma };

export async function resetDatabase(): Promise<void> {
  await prisma.$executeRawUnsafe(
    "TRUNCATE TABLE task_categories, tasks, categories, refresh_tokens, user_sessions, users RESTART IDENTITY CASCADE",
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
