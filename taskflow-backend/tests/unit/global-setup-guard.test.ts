import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecFileSync, mockVerifyConnection, mockTestDatabaseUrl } =
  vi.hoisted(() => ({
    mockExecFileSync: vi.fn(),
    mockVerifyConnection: vi.fn(),
    mockTestDatabaseUrl:
      "postgresql://taskflow:taskflow_dev_password@127.0.0.1:5433/taskflow_test?schema=public",
  }));

vi.mock("node:child_process", () => ({
  execFileSync: mockExecFileSync,
}));

vi.mock("../setup/test-database-url", () => ({
  resolveTestDatabaseUrl: () => mockTestDatabaseUrl,
  verifyTestDatabaseConnection: mockVerifyConnection,
}));

import globalSetup from "../setup/global-setup";

beforeEach(() => {
  mockExecFileSync.mockReset();
  mockVerifyConnection.mockReset().mockResolvedValue(undefined);
});

describe("integration global setup safety", () => {
  it("verifies the live test target before applying migrations", async () => {
    await globalSetup();

    expect(mockVerifyConnection).toHaveBeenCalledWith(mockTestDatabaseUrl);
    expect(mockExecFileSync).toHaveBeenCalledWith(
      expect.stringContaining("node_modules/.bin/prisma"),
      ["migrate", "deploy"],
      expect.objectContaining({
        env: expect.objectContaining({ DATABASE_URL: mockTestDatabaseUrl }),
      }),
    );
    const verificationOrder = mockVerifyConnection.mock.invocationCallOrder[0];
    const migrationOrder = mockExecFileSync.mock.invocationCallOrder[0];

    expect(verificationOrder).toBeDefined();
    expect(migrationOrder).toBeDefined();

    if (verificationOrder === undefined || migrationOrder === undefined) {
      throw new Error("Expected verification and migration calls to be recorded.");
    }

    expect(verificationOrder).toBeLessThan(migrationOrder);
  });

  it("never starts migrations when live target verification fails", async () => {
    mockVerifyConnection.mockRejectedValue(
      new Error("Refusing to run database tests: target is not safe"),
    );

    await expect(globalSetup()).rejects.toThrow(/target is not safe/);
    expect(mockExecFileSync).not.toHaveBeenCalled();
  });
});
