import { describe, expect, it, vi } from "vitest";

import {
  verifyTestDatabaseConnection,
  type TestDatabaseIdentity,
} from "../setup/test-database-url";

const TEST_DATABASE_URL =
  "postgresql://taskflow:taskflow_dev_password@127.0.0.1:5433/taskflow_test?schema=public";
const VERIFIED_IDENTITY: TestDatabaseIdentity = {
  databaseName: "taskflow_test",
  username: "taskflow",
  schemaName: "public",
  serverAddress: "127.0.0.1",
};

function createProbe() {
  return {
    connect: vi.fn<() => Promise<void>>(),
    query: vi.fn<() => Promise<{ rows: unknown[] }>>(),
    end: vi.fn<() => Promise<void>>(),
  };
}

describe("verifyTestDatabaseConnection", () => {
  it("checks the live database, role, schema, and loopback server", async () => {
    const probe = createProbe();
    probe.connect.mockResolvedValue(undefined);
    probe.query.mockResolvedValue({ rows: [VERIFIED_IDENTITY] });
    probe.end.mockResolvedValue(undefined);

    await verifyTestDatabaseConnection(TEST_DATABASE_URL, () => probe);

    expect(probe.query).toHaveBeenCalledWith(
      expect.stringContaining("inet_server_addr()"),
    );
    expect(probe.end).toHaveBeenCalledTimes(1);
  });

  it("rejects a target whose live server address is not loopback", async () => {
    const probe = createProbe();
    probe.connect.mockResolvedValue(undefined);
    probe.query.mockResolvedValue({
      rows: [{ ...VERIFIED_IDENTITY, serverAddress: "203.0.113.10" }],
    });
    probe.end.mockResolvedValue(undefined);

    await expect(
      verifyTestDatabaseConnection(TEST_DATABASE_URL, () => probe),
    ).rejects.toThrow(/loopback server address/);
    expect(probe.end).toHaveBeenCalledTimes(1);
  });

  it("rejects a malformed live identity before authorizing database setup", async () => {
    const probe = createProbe();
    probe.connect.mockResolvedValue(undefined);
    probe.query.mockResolvedValue({ rows: [{ databaseName: "taskflow_test" }] });
    probe.end.mockResolvedValue(undefined);

    await expect(
      verifyTestDatabaseConnection(TEST_DATABASE_URL, () => probe),
    ).rejects.toThrow(/did not return its database identity/);
    expect(probe.end).toHaveBeenCalledTimes(1);
  });

  it("stops before a caller can migrate or reset when PostgreSQL is unreachable", async () => {
    const probe = createProbe();
    probe.connect.mockRejectedValue(new Error("connection refused"));

    await expect(
      verifyTestDatabaseConnection(TEST_DATABASE_URL, () => probe),
    ).rejects.toThrow(/no migration or reset was attempted/);
    expect(probe.query).not.toHaveBeenCalled();
    expect(probe.end).not.toHaveBeenCalled();
  });
});
