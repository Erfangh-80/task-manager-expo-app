import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { queryRawUnsafeMock, executeRawUnsafeMock } = vi.hoisted(() => ({
  queryRawUnsafeMock: vi.fn(),
  executeRawUnsafeMock: vi.fn(),
}));

vi.mock("../../src/db/prisma", () => ({
  prisma: {
    $queryRawUnsafe: queryRawUnsafeMock,
    $executeRawUnsafe: executeRawUnsafeMock,
  },
}));

import { resetDatabase } from "../helpers/test-db";

const TEST_DATABASE_URL =
  "postgresql://taskflow:taskflow_dev_password@127.0.0.1:5433/taskflow_test?schema=public";
const VERIFIED_IDENTITY = {
  databaseName: "taskflow_test",
  username: "taskflow",
  schemaName: "public",
  serverAddress: "127.0.0.1",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

beforeEach(() => {
  vi.stubEnv("TEST_DATABASE_URL", TEST_DATABASE_URL);
  vi.stubEnv("DATABASE_URL", TEST_DATABASE_URL);
  queryRawUnsafeMock.mockReset();
  executeRawUnsafeMock.mockReset();
  queryRawUnsafeMock.mockResolvedValue([VERIFIED_IDENTITY]);
  executeRawUnsafeMock.mockResolvedValue(0);
});

describe("resetDatabase safety guard", () => {
  it("checks the Prisma connection identity before truncating", async () => {
    await resetDatabase();

    expect(queryRawUnsafeMock).toHaveBeenCalledWith(
      expect.stringContaining("inet_server_addr()"),
    );
    expect(executeRawUnsafeMock).toHaveBeenCalledWith(
      expect.stringContaining("TRUNCATE TABLE"),
    );
    const identityCheckOrder = queryRawUnsafeMock.mock.invocationCallOrder[0];
    const truncateOrder = executeRawUnsafeMock.mock.invocationCallOrder[0];

    expect(identityCheckOrder).toBeDefined();
    expect(truncateOrder).toBeDefined();

    if (identityCheckOrder === undefined || truncateOrder === undefined) {
      throw new Error("Expected identity-check and truncation calls to be recorded.");
    }

    expect(identityCheckOrder).toBeLessThan(truncateOrder);
  });

  it("does not truncate when Prisma is connected to another database", async () => {
    queryRawUnsafeMock.mockResolvedValue([
      { ...VERIFIED_IDENTITY, databaseName: "production_test" },
    ]);

    await expect(resetDatabase()).rejects.toThrow(/expected database/);
    expect(executeRawUnsafeMock).not.toHaveBeenCalled();
  });

  it("does not query or truncate when DATABASE_URL differs from the verified URL", async () => {
    vi.stubEnv(
      "DATABASE_URL",
      "postgresql://taskflow:other_password@127.0.0.1:5433/taskflow_test?schema=public",
    );

    await expect(resetDatabase()).rejects.toThrow(/exactly match/);
    expect(queryRawUnsafeMock).not.toHaveBeenCalled();
    expect(executeRawUnsafeMock).not.toHaveBeenCalled();
  });

  it("does not truncate when PostgreSQL does not return an identity", async () => {
    queryRawUnsafeMock.mockResolvedValue([]);

    await expect(resetDatabase()).rejects.toThrow(/did not return its identity/);
    expect(executeRawUnsafeMock).not.toHaveBeenCalled();
  });
});
