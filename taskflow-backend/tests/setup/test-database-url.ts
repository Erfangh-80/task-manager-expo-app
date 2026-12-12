const DEFAULT_TEST_DATABASE_URL =
  "postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow_test?schema=public";

/**
 * Resolves the database URL used by the test suite and refuses to continue
 * unless the target database name ends with `_test`. This protects the
 * development database from destructive truncation.
 */
export function resolveTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const databaseName = new URL(url).pathname.replace(/^\/+/, "");

  if (!databaseName.endsWith("_test")) {
    throw new Error(
      `Refusing to run integration tests against database "${databaseName}". ` +
        "TEST_DATABASE_URL must point to a database whose name ends with _test.",
    );
  }

  return url;
}
