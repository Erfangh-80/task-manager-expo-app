import { env } from "../config/env";
import { pingDatabase, prisma } from "./prisma";

async function main(): Promise<void> {
  try {
    await pingDatabase();
    const host = new URL(env.DATABASE_URL).host;
    console.log(`[taskflow-backend] PostgreSQL connection OK (${host})`);
  } catch (error) {
    console.error("[taskflow-backend] PostgreSQL connection failed", error);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

void main();
