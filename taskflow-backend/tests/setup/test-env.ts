import { resolveTestDatabaseUrl } from "./test-database-url";

// Runs before any application module is imported so `src/config/env.ts` reads
// the dedicated test database instead of the development database.
process.env.DATABASE_URL = resolveTestDatabaseUrl();
process.env.NODE_ENV = "test";
