import { describe, expect, it } from "vitest";

import {
  parseAccessTokenTtl,
  parseEnv,
  parsePasswordResetTokenTtl,
} from "../src/config/env";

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
    expect(env.AUTH_PASSWORD_RESET_TOKEN_TTL).toBe(1800);
    expect(env.AUTH_PASSWORD_RESET_URL).toBe("taskflow://password-reset-confirm");
    expect(env.SMTP_PORT).toBe(587);
    expect(env.SMTP_SECURE).toBe(false);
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

describe("parsePasswordResetTokenTtl", () => {
  it.each([
    ["60s", 60],
    ["30m", 1800],
    ["24h", 86400],
  ])("accepts a configurable reset-token TTL %s", (value, expected) => {
    expect(parsePasswordResetTokenTtl(value)).toBe(expected);
  });

  it.each(["59s", "25h", "0m", "30", "1.5h", "-1m"])(
    "rejects unsafe or malformed reset-token TTL %s",
    (value) => {
      expect(() => parsePasswordResetTokenTtl(value)).toThrow();
    },
  );
});

describe("password recovery SMTP configuration", () => {
  it("accepts provider-neutral SMTP settings with optional paired authentication", () => {
    const env = parseEnv(
      validEnv({
        SMTP_HOST: "mail.example.test",
        SMTP_PORT: "2525",
        SMTP_SECURE: "true",
        SMTP_AUTH_USER: "smtp-user",
        SMTP_AUTH_PASSWORD: "smtp-password",
        SMTP_FROM_EMAIL: "no-reply@example.test",
        SMTP_FROM_NAME: "TaskFlow Support",
        AUTH_PASSWORD_RESET_URL: "https://app.example.test/password-reset",
        AUTH_PASSWORD_RESET_TOKEN_TTL: "45m",
      }),
    );

    expect(env).toMatchObject({
      SMTP_HOST: "mail.example.test",
      SMTP_PORT: 2525,
      SMTP_SECURE: true,
      SMTP_AUTH_USER: "smtp-user",
      SMTP_AUTH_PASSWORD: "smtp-password",
      SMTP_FROM_EMAIL: "no-reply@example.test",
      SMTP_FROM_NAME: "TaskFlow Support",
      AUTH_PASSWORD_RESET_URL: "https://app.example.test/password-reset",
      AUTH_PASSWORD_RESET_TOKEN_TTL: 2700,
    });
  });

  it("allows a provider-neutral unauthenticated SMTP relay outside production", () => {
    expect(
      parseEnv(
        validEnv({
          SMTP_HOST: "relay.example.test",
          SMTP_FROM_EMAIL: "no-reply@example.test",
        }),
      ).SMTP_AUTH_USER,
    ).toBeUndefined();
  });

  it("requires SMTP host and sender configuration in production", () => {
    expect(() =>
      parseEnv(
        validEnv({
          NODE_ENV: "production",
          CORS_ALLOWED_ORIGINS: "https://app.example.test",
        }),
      ),
    ).toThrow(/SMTP_HOST/);
  });

  it("requires both SMTP authentication fields together", () => {
    expect(() =>
      parseEnv(validEnv({ SMTP_AUTH_USER: "smtp-user" })),
    ).toThrow(/SMTP_AUTH_PASSWORD/);
    expect(() =>
      parseEnv(validEnv({ SMTP_AUTH_PASSWORD: "smtp-password" })),
    ).toThrow(/SMTP_AUTH_USER/);
  });

  it.each([
    "javascript:alert(1)",
    "file:///etc/passwd",
    "https://user:pass@app.example.test/reset",
    "taskflow://password-reset#fragment",
  ])("rejects unsafe password-reset base URL %s", (url) => {
    expect(() =>
      parseEnv(validEnv({ AUTH_PASSWORD_RESET_URL: url })),
    ).toThrow(/AUTH_PASSWORD_RESET_URL/);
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
