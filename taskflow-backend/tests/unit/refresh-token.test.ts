import { describe, expect, it } from "vitest";

import {
  generateRawToken,
  generateTokenFamilyId,
  hashRefreshToken,
  isUuid,
} from "../../src/modules/auth/refresh-token";

describe("refresh tokens", () => {
  it("generates unique opaque base64url values", () => {
    const first = generateRawToken();
    const second = generateRawToken();

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(first, "base64url")).toHaveLength(32);
  });

  it("hashes deterministically with a secret", () => {
    const raw = generateRawToken();
    const first = hashRefreshToken(raw, "secret-one");
    const second = hashRefreshToken(raw, "secret-one");

    expect(first).toBe(second);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(first).not.toBe(raw);
    expect(hashRefreshToken(raw, "secret-two")).not.toBe(first);
  });

  it("generates valid token family UUIDs", () => {
    expect(isUuid(generateTokenFamilyId())).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
  });
});
