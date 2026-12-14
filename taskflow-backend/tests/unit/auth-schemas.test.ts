import { describe, expect, it } from "vitest";

import {
  loginSchema,
  logoutRequestSchema,
  passwordChangeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  refreshRequestSchema,
  registerSchema,
} from "../../src/modules/auth/auth.schemas";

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

  it("accepts exactly 50 display-name code points and rejects longer names", () => {
    expect(
      registerSchema.safeParse({
        email: "user@example.com",
        password: validPassword,
        displayName: "😀".repeat(50),
      }).success,
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        email: "user@example.com",
        password: validPassword,
        displayName: "😀".repeat(51),
      }).success,
    ).toBe(false);
  });

  it("defaults an absent timezone at the service layer, not the schema", () => {
    const result = registerSchema.parse({
      email: "user@example.com",
      password: validPassword,
      displayName: "User",
    });

    expect(result.timezone).toBeUndefined();
  });

  it("rejects locale because language preference is app-local", () => {
    expect(
      registerSchema.safeParse({
        email: "user@example.com",
        password: validPassword,
        displayName: "User",
        locale: "en",
      }).success,
    ).toBe(false);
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

describe("refresh and logout request schemas", () => {
  it("rejects unknown refresh-token fields", () => {
    expect(
      refreshRequestSchema.safeParse({ refreshToken: "opaque", extra: true })
        .success,
    ).toBe(false);
  });

  it("allows an absent refresh token so the controller preserves its 401 response", () => {
    expect(refreshRequestSchema.parse({})).toEqual({});
  });

  it("accepts only an empty logout body", () => {
    expect(logoutRequestSchema.safeParse({}).success).toBe(true);
    expect(logoutRequestSchema.safeParse({ extra: true }).success).toBe(false);
  });
});

describe("passwordChangeSchema", () => {
  it("accepts the approved fields without trimming password values", () => {
    const input = {
      currentPassword: " current password  ",
      newPassword: " new password value ",
    };

    expect(passwordChangeSchema.parse(input)).toEqual(input);
  });

  it("rejects a new password equal to the current password", () => {
    const password = "current password value";

    expect(
      passwordChangeSchema.safeParse({
        currentPassword: password,
        newPassword: password,
      }).success,
    ).toBe(false);
  });
});

describe("password reset schemas", () => {
  it("trims and validates request email while rejecting unknown fields", () => {
    expect(
      passwordResetRequestSchema.parse({ email: " User@Example.com " }),
    ).toEqual({ email: "User@Example.com" });
    expect(
      passwordResetRequestSchema.safeParse({
        email: "user@example.com",
        userId: "untrusted",
      }).success,
    ).toBe(false);
  });

  it("keeps reset tokens and passwords unchanged and enforces the shared password policy", () => {
    const input = {
      token: " raw-token-value ",
      newPassword: " replacement password ",
    };

    expect(passwordResetConfirmSchema.parse(input)).toEqual(input);
    expect(
      passwordResetConfirmSchema.safeParse({ token: "token", newPassword: "short" })
        .success,
    ).toBe(false);
  });

  it("rejects empty or oversized reset tokens and unknown fields", () => {
    expect(
      passwordResetConfirmSchema.safeParse({ token: "", newPassword: validPassword })
        .success,
    ).toBe(false);
    expect(
      passwordResetConfirmSchema.safeParse({
        token: "t".repeat(257),
        newPassword: validPassword,
      }).success,
    ).toBe(false);
    expect(
      passwordResetConfirmSchema.safeParse({
        token: "token",
        newPassword: validPassword,
        email: "user@example.com",
      }).success,
    ).toBe(false);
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

  it("rejects unknown top-level fields", () => {
    expect(() =>
      loginSchema.parse({
        email: "user@example.com",
        password: validPassword,
        unexpected: true,
      }),
    ).toThrow();
  });

  it("rejects unknown device metadata fields", () => {
    expect(() =>
      loginSchema.parse({
        email: "user@example.com",
        password: validPassword,
        device: { platform: "android", unexpected: true },
      }),
    ).toThrow();
  });
});
