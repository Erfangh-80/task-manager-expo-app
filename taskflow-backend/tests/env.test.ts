import { describe, expect, it } from "vitest";

import { parseAccessTokenTtl, parseEnv } from "../src/config/env";

const validDatabaseUrl = "postgresql://taskflow:secret@localhost:5433/taskflow";
const accessSecret = "a".repeat(32);
const refreshSecret = "b".repeat(32);

function validEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    DATABASE_URL: validDatabaseUrl,
    AUTH_ACCESS_TOKEN_SECRET: accessSecret,
    AUTH_REFRESH_TOKEN_SECRET: refreshSecret,
    ...overrides,
  };
}

describe("parseEnv", () => {
  it("applies safe defaults", () => {
    const env = parseEnv(validEnv());

    expect(env.NODE_ENV).toBe("development");
    expect(env.PORT).toBe(3000);
    expect(env.HOST).toBe("0.0.0.0");
    expect(env.AUTH_ACCESS_TOKEN_TTL).toBe(900);
  });

  it("coerces PORT to a number", () => {
    const env = parseEnv(validEnv({ PORT: "8080" }));

    expect(env.PORT).toBe(8080);
  });

  it("allows the bind host to be overridden", () => {
    expect(parseEnv(validEnv({ HOST: " 127.0.0.1 " })).HOST).toBe(
      "127.0.0.1",
    );
    expect(parseEnv(validEnv({ HOST: "::" })).HOST).toBe("::");
  });

  it("rejects a blank bind host", () => {
    expect(() => parseEnv(validEnv({ HOST: "   " }))).toThrow(/HOST/);
  });

  it("defaults CORS to the Expo web development origins outside production", () => {
    const env = parseEnv(validEnv());

    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      "http://localhost:8081",
      "http://127.0.0.1:8081",
    ]);
  });

  it("parses a comma-separated CORS allowlist and trims whitespace", () => {
    const env = parseEnv(
      validEnv({
        CORS_ALLOWED_ORIGINS:
          " http://localhost:8081 , https://app.example.com ",
      }),
    );

    expect(env.CORS_ALLOWED_ORIGINS).toEqual([
      "http://localhost:8081",
      "https://app.example.com",
    ]);
  });

  it("rejects wildcard CORS origins", () => {
    expect(() =>
      parseEnv(validEnv({ CORS_ALLOWED_ORIGINS: "*" })),
    ).toThrow(/wildcard/i);
  });

  it("rejects malformed CORS origins", () => {
    expect(() =>
      parseEnv(validEnv({ CORS_ALLOWED_ORIGINS: "localhost:8081" })),
    ).toThrow(/CORS_ALLOWED_ORIGINS/);
  });

  it("requires an explicit CORS allowlist in production", () => {
    expect(() =>
      parseEnv(validEnv({ NODE_ENV: "production" })),
    ).toThrow(/CORS_ALLOWED_ORIGINS/);
  });

  it("rejects missing DATABASE_URL", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("rejects non-PostgreSQL DATABASE_URL values", () => {
    expect(() => parseEnv(validEnv({ DATABASE_URL: "mysql://localhost/taskflow" }))).toThrow(
      /PostgreSQL connection string/,
    );
  });

  it("rejects invalid ports", () => {
    expect(() => parseEnv(validEnv({ PORT: "70000" }))).toThrow(/PORT/);
  });

  it("requires both auth secrets", () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: validDatabaseUrl,
        AUTH_ACCESS_TOKEN_SECRET: accessSecret,
      }),
    ).toThrow(/AUTH_REFRESH_TOKEN_SECRET/);

    expect(() =>
      parseEnv({
        DATABASE_URL: validDatabaseUrl,
        AUTH_REFRESH_TOKEN_SECRET: refreshSecret,
      }),
    ).toThrow(/AUTH_ACCESS_TOKEN_SECRET/);
  });

  it("rejects short secrets", () => {
    expect(() =>
      parseEnv(validEnv({ AUTH_ACCESS_TOKEN_SECRET: "short" })),
    ).toThrow(/at least 32/);
  });

  it("rejects identical access and refresh secrets", () => {
    expect(() =>
      parseEnv(validEnv({ AUTH_REFRESH_TOKEN_SECRET: accessSecret })),
    ).toThrow(/must differ/);
  });
});

describe("parseAccessTokenTtl", () => {
  it.each([
    ["900s", 900],
    ["15m", 900],
  ])("accepts the approved 15-minute TTL %s", (value, expected) => {
    expect(parseAccessTokenTtl(value)).toBe(expected);
  });

  it.each([
    "5m",
    "300s",
    "14m",
    "16m",
    "901s",
    "0s",
    "15",
    "0.25h",
    "-1m",
    "15 d",
  ])(
    "rejects %s",
    (value) => {
      expect(() => parseAccessTokenTtl(value)).toThrow();
    },
  );
});
