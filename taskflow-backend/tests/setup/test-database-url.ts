import { isIP } from "node:net";

import { Client } from "pg";

const DEFAULT_TEST_DATABASE_URL =
  "postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow_test?schema=public";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const ALLOWED_QUERY_PARAMETERS = new Set([
  "schema",
  "sslmode",
  "application_name",
  "connect_timeout",
]);

export interface TestDatabaseTarget {
  connectionString: string;
  host: string;
  port: number;
  databaseName: string;
  username: string;
  schema: "public";
}

export interface TestDatabaseIdentity extends Record<string, unknown> {
  databaseName: string;
  username: string;
  schemaName: string;
  serverAddress: string | null;
}

export class TestDatabaseSafetyError extends Error {
  constructor(message: string) {
    super(`Refusing to run database tests: ${message}`);
    this.name = "TestDatabaseSafetyError";
  }
}

/**
 * Allows destructive test setup only for an explicitly local PostgreSQL target
 * in the public schema. The live database identity is checked separately
 * before migrations and every TRUNCATE.
 */
export function parseTestDatabaseUrl(connectionString: string): TestDatabaseTarget {
  let url: URL;

  try {
    url = new URL(connectionString);
  } catch {
    throw new TestDatabaseSafetyError("TEST_DATABASE_URL is not a valid URL.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must use the PostgreSQL protocol.",
    );
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();

  if (!LOOPBACK_HOSTS.has(host)) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must target localhost or a loopback IP address.",
    );
  }

  const port = Number(url.port);

  if (!url.port || !Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must include an explicit valid PostgreSQL port.",
    );
  }

  let databaseName: string;
  let username: string;

  try {
    databaseName = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
    username = decodeURIComponent(url.username);
  } catch {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL contains invalid percent-encoding.",
    );
  }

  if (!databaseName.endsWith("_test") || databaseName.includes("/")) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must name a dedicated database ending in _test.",
    );
  }

  if (!username) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must include the expected PostgreSQL role.",
    );
  }

  if (url.hash) {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must not contain a URL fragment.",
    );
  }

  for (const parameter of url.searchParams.keys()) {
    if (
      parameter !== parameter.toLowerCase() ||
      !ALLOWED_QUERY_PARAMETERS.has(parameter)
    ) {
      throw new TestDatabaseSafetyError(
        `TEST_DATABASE_URL contains unsupported connection parameter "${parameter}".`,
      );
    }
  }

  const schemas = url.searchParams.getAll("schema");

  if (schemas.length !== 1 || schemas[0] !== "public") {
    throw new TestDatabaseSafetyError(
      "TEST_DATABASE_URL must select exactly the public schema.",
    );
  }

  return {
    connectionString,
    host,
    port,
    databaseName,
    username,
    schema: "public",
  };
}

/**
 * Resolve only TEST_DATABASE_URL (or the checked-in local test default); never
 * inherit DATABASE_URL, which may point at a development or production DB.
 */
export function resolveTestDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL?.trim() || DEFAULT_TEST_DATABASE_URL;
  parseTestDatabaseUrl(url);
  return url;
}

interface TestDatabaseProbe {
  connect(): Promise<void>;
  query(query: string): Promise<{ rows: unknown[] }>;
  end(): Promise<void>;
}

function isTestDatabaseIdentity(value: unknown): value is TestDatabaseIdentity {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const identity = value as Record<string, unknown>;

  return (
    typeof identity.databaseName === "string" &&
    typeof identity.username === "string" &&
    typeof identity.schemaName === "string" &&
    (typeof identity.serverAddress === "string" || identity.serverAddress === null)
  );
}

function createTestDatabaseProbe(connectionString: string): TestDatabaseProbe {
  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 4_000,
  });

  return {
    async connect() {
      await client.connect();
    },
    async query(query) {
      const result = await client.query(query);
      return { rows: result.rows };
    },
    end: () => client.end(),
  };
}

function isLoopbackAddress(address: string | null): boolean {
  if (!address) {
    return false;
  }

  const addressParts = address.toLowerCase().split("/");
  const host = addressParts[0];

  if (!host || addressParts.length > 2) {
    return false;
  }

  const prefix = addressParts[1];
  const ipVersion = isIP(host);

  if (ipVersion === 0) {
    return false;
  }

  const fullHostPrefix = ipVersion === 4 ? "32" : "128";

  if (prefix !== undefined && prefix !== fullHostPrefix) {
    return false;
  }

  if (ipVersion === 4) {
    return host.startsWith("127.");
  }

  return host === "::1" || host === "0:0:0:0:0:0:0:1";
}

export function assertTestDatabaseIdentity(
  target: TestDatabaseTarget,
  identity: TestDatabaseIdentity,
): void {
  if (
    identity.databaseName !== target.databaseName ||
    identity.username !== target.username ||
    identity.schemaName !== target.schema ||
    !isLoopbackAddress(identity.serverAddress)
  ) {
    throw new TestDatabaseSafetyError(
      `PostgreSQL reported database "${identity.databaseName}", role "${identity.username}", ` +
        `schema "${identity.schemaName}", and server address "${identity.serverAddress}"; ` +
        `expected database "${target.databaseName}", role "${target.username}", ` +
        `schema "${target.schema}", and a loopback server address.`,
    );
  }
}

export function assertTestDatabaseUrlMatches(
  configuredUrl: string,
  expectedUrl: string,
): void {
  parseTestDatabaseUrl(configuredUrl);
  parseTestDatabaseUrl(expectedUrl);

  if (configuredUrl !== expectedUrl) {
    throw new TestDatabaseSafetyError(
      "DATABASE_URL does not exactly match the verified TEST_DATABASE_URL connection string.",
    );
  }
}

/**
 * Proves that PostgreSQL is reachable at the local URL and reports the exact
 * database and role configured for the test run. A failure happens before any
 * migration or destructive reset is attempted.
 */
export async function verifyTestDatabaseConnection(
  connectionString: string = resolveTestDatabaseUrl(),
  createProbe: (url: string) => TestDatabaseProbe = createTestDatabaseProbe,
): Promise<void> {
  const target = parseTestDatabaseUrl(connectionString);
  const client = createProbe(target.connectionString);
  let connected = false;

  try {
    await client.connect();
    connected = true;

    const result = await client.query(
      "SELECT current_database() AS \"databaseName\", " +
        "current_user AS \"username\", " +
        "current_schema() AS \"schemaName\", " +
        "inet_server_addr()::text AS \"serverAddress\"",
    );
    const identity = result.rows[0];

    if (!isTestDatabaseIdentity(identity)) {
      throw new TestDatabaseSafetyError(
        "PostgreSQL did not return its database identity.",
      );
    }

    assertTestDatabaseIdentity(target, identity);
  } catch (error) {
    if (error instanceof TestDatabaseSafetyError) {
      throw error;
    }

    throw new TestDatabaseSafetyError(
      `could not verify PostgreSQL at ${target.host}:${target.port}/${target.databaseName}; ` +
        "no migration or reset was attempted.",
    );
  } finally {
    if (connected) {
      await client.end().catch(() => undefined);
    }
  }
}
