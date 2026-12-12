import { describe, expect, it } from "vitest";

import { loginSchema, registerSchema } from "../../src/modules/auth/auth.schemas";

const validPassword = "correct horse battery";

describe("registerSchema", () => {
  it("accepts a valid registration and trims surrounding whitespace", () => {
    const result = registerSchema.parse({
      email: "  User@Example.com  ",
      password: validPassword,
      displayName: "  User Name  ",
    });

    expect(result.email).toBe("User@Example.com");
    expect(result.displayName).toBe("User Name");
  });

  it("defaults an absent timezone at the service layer, not the schema", () => {
    const result = registerSchema.parse({
      email: "user@example.com",
      password: validPassword,
      displayName: "User",
    });

    expect(result.timezone).toBeUndefined();
  });

  it.each(["user", "user@", "@example.com", "user@example", "a@b@c.com", "user @example.com"])(
    "rejects invalid email %s",
    (email) => {
      expect(() =>
        registerSchema.parse({ email, password: validPassword, displayName: "User" }),
      ).toThrow();
    },
  );

  it("rejects a password shorter than 12 Unicode code points", () => {
    expect(() =>
      registerSchema.parse({
        email: "user@example.com",
        password: "short",
        displayName: "User",
      }),
    ).toThrow();
  });

  it("counts password length by code points, not UTF-16 units", () => {
    const twelveEmoji = "😀".repeat(12);

    expect(() =>
      registerSchema.parse({
        email: "user@example.com",
        password: twelveEmoji,
        displayName: "User",
      }),
    ).not.toThrow();
  });

  it("rejects an invalid IANA timezone", () => {
    expect(() =>
      registerSchema.parse({
        email: "user@example.com",
        password: validPassword,
        displayName: "User",
        timezone: "Mars/Olympus",
      }),
    ).toThrow();
  });
});

describe("loginSchema", () => {
  it("accepts valid device metadata", () => {
    const result = loginSchema.parse({
      email: "user@example.com",
      password: validPassword,
      device: {
        deviceId: "device-1",
        label: "Pixel",
        platform: "android",
        appVersion: "1.0.0",
      },
    });

    expect(result.device?.platform).toBe("android");
  });

  it("rejects an unknown platform", () => {
    expect(() =>
      loginSchema.parse({
        email: "user@example.com",
        password: validPassword,
        device: { platform: "windows" },
      }),
    ).toThrow();
  });

  it("does not reject unknown top-level fields", () => {
    const result = loginSchema.parse({
      email: "user@example.com",
      password: validPassword,
      unexpected: true,
    });

    expect(result).not.toHaveProperty("unexpected");
  });
});
