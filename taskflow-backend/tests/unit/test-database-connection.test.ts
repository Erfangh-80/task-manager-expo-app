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

  it.each([
    "127.0.0.1/32",
    "127.0.0.1",
    "::1/128",
    "::1",
    "127.42.0.9/32",
    "0:0:0:0:0:0:0:1/128",
  ])("accepts valid loopback server address %s", async (serverAddress) => {
    const probe = createProbe();
    probe.connect.mockResolvedValue(undefined);
    probe.query.mockResolvedValue({
      rows: [{ ...VERIFIED_IDENTITY, serverAddress }],
    });
    probe.end.mockResolvedValue(undefined);

    await expect(
      verifyTestDatabaseConnection(TEST_DATABASE_URL, () => probe),
    ).resolves.toBeUndefined();
    expect(probe.end).toHaveBeenCalledTimes(1);
  });

  it.each([
    "172.22.0.2/32",
    "172.22.0.2",
    "10.0.0.5/32",
    "192.168.1.10/32",
    "203.0.113.10/32",
    "2001:db8::1/128",
    "127.0.0.1/31",
    "127.0.0.1/33",
    "127.0.0.1/not-a-prefix",
    "127.0.0.1/32/extra",
    "127.0.0.1//32",
    "127.0.0.1/",
    "127.0.0.1/032",
    "not-an-ip/32",
    "",
  ])("rejects non-loopback or malformed server address %s", async (serverAddress) => {
    const probe = createProbe();
    probe.connect.mockResolvedValue(undefined);
    probe.query.mockResolvedValue({
      rows: [{ ...VERIFIED_IDENTITY, serverAddress }],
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
