import { describe, expect, it } from "vitest";

import {
  buildPasswordResetUrl,
  generatePasswordResetToken,
  hashPasswordResetToken,
} from "../../src/modules/auth/password-reset-token";

describe("password reset tokens", () => {
  it("generates high-entropy opaque base64url tokens", () => {
    const first = generatePasswordResetToken();
    const second = generatePasswordResetToken();

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(first, "base64url")).toHaveLength(32);
  });

  it("stores a deterministic SHA-256 digest that does not reveal the raw token", () => {
    const raw = generatePasswordResetToken();
    const digest = hashPasswordResetToken(raw);

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toBe(raw);
    expect(hashPasswordResetToken(raw)).toBe(digest);
  });

  it("adds the raw token only as an encoded query parameter to the configured reset URL", () => {
    const url = buildPasswordResetUrl(
      "taskflow://password-reset?source=email",
      "token_with-safe.chars",
    );

    expect(url).toBe(
      "taskflow://password-reset?source=email&token=token_with-safe.chars",
    );
  });
});
