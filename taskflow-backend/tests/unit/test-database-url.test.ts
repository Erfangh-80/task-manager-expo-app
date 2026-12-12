import { afterEach, describe, expect, it, vi } from "vitest";

import {
  assertTestDatabaseIdentity,
  assertTestDatabaseUrlMatches,
  parseTestDatabaseUrl,
  resolveTestDatabaseUrl,
} from "../setup/test-database-url";

const LOCAL_TEST_URL =
  "postgresql://taskflow:taskflow_dev_password@127.0.0.1:5433/taskflow_test?schema=public";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("test database target safety", () => {
  it("accepts an explicit loopback PostgreSQL test target", () => {
    expect(parseTestDatabaseUrl(LOCAL_TEST_URL)).toMatchObject({
      host: "127.0.0.1",
      port: 5433,
      databaseName: "taskflow_test",
      username: "taskflow",
      schema: "public",
    });
  });

  it.each([
    ["remote database", "postgresql://taskflow:secret@db.example.com:5433/taskflow_test?schema=public"],
    ["private network host", "postgresql://taskflow:secret@10.0.0.10:5433/taskflow_test?schema=public"],
    ["non-test database", "postgresql://taskflow:secret@127.0.0.1:5433/taskflow?schema=public"],
    ["unsupported protocol", "mysql://taskflow:secret@127.0.0.1:5433/taskflow_test?schema=public"],
    ["missing explicit port", "postgresql://taskflow:secret@127.0.0.1/taskflow_test?schema=public"],
    ["host override query", "postgresql://taskflow:secret@127.0.0.1:5433/taskflow_test?schema=public&host=db.example.com"],
    ["non-public schema", "postgresql://taskflow:secret@127.0.0.1:5433/taskflow_test?schema=production"],
  ])("rejects %s even when the URL looks test-like", (_label, url) => {
    expect(() => parseTestDatabaseUrl(url)).toThrow(/Refusing/);
  });

  it("does not derive the test target from DATABASE_URL", () => {
    vi.stubEnv("TEST_DATABASE_URL", "");
    vi.stubEnv("DATABASE_URL", "postgresql://prod:secret@db.example.com:5432/app");

    expect(resolveTestDatabaseUrl()).toBe(
      "postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow_test?schema=public",
    );
  });

  it("matches the live PostgreSQL identity to the URL database and role", () => {
    const target = parseTestDatabaseUrl(LOCAL_TEST_URL);

    expect(() =>
      assertTestDatabaseIdentity(target, {
        databaseName: "taskflow_test",
        username: "taskflow",
        schemaName: "public",
        serverAddress: "127.0.0.1",
      }),
    ).not.toThrow();

    expect(() =>
      assertTestDatabaseIdentity(target, {
        databaseName: "production_test",
        username: "taskflow",
        schemaName: "public",
        serverAddress: "127.0.0.1",
      }),
    ).toThrow(/Refusing/);

    expect(() =>
      assertTestDatabaseIdentity(target, {
        databaseName: "taskflow_test",
        username: "taskflow",
        schemaName: "public",
        serverAddress: "203.0.113.10",
      }),
    ).toThrow(/loopback server address/);

    expect(() =>
      assertTestDatabaseIdentity(target, {
        databaseName: "taskflow_test",
        username: "taskflow",
        schemaName: "private",
        serverAddress: "127.0.0.1",
      }),
    ).toThrow(/schema/);
  });

  it("requires Prisma to use the exact verified connection string", () => {
    const changedPassword =
      "postgresql://taskflow:other_password@127.0.0.1:5433/taskflow_test?schema=public";

    expect(() =>
      assertTestDatabaseUrlMatches(LOCAL_TEST_URL, LOCAL_TEST_URL),
    ).not.toThrow();
    expect(() =>
      assertTestDatabaseUrlMatches(changedPassword, LOCAL_TEST_URL),
    ).toThrow(/exactly match/);
  });
});
