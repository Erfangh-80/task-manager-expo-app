import { execFileSync } from "node:child_process";
import path from "node:path";

import { resolveTestDatabaseUrl } from "./test-database-url";

/**
 * Applies committed migrations to the dedicated test database before the
 * integration suite runs. `prisma migrate deploy` is idempotent.
 */
export default function globalSetup(): void {
  const testDatabaseUrl = resolveTestDatabaseUrl();
  const projectRoot = path.resolve(__dirname, "..", "..");
  const prismaBinary = path.join(projectRoot, "node_modules", ".bin", "prisma");

  execFileSync(prismaBinary, ["migrate", "deploy"], {
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: testDatabaseUrl },
    stdio: "pipe",
  });
}
