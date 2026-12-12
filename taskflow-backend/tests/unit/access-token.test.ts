import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";

import { env } from "../../src/config/env";
import { signAccessToken, verifyAccessToken } from "../../src/modules/auth/access-token";

const userId = "11111111-1111-4111-8111-111111111111";
const sessionId = "22222222-2222-4222-8222-222222222222";

describe("access token", () => {
  it("signs and verifies HS256 claims", () => {
    const token = signAccessToken({ userId, sessionId });
    const claims = verifyAccessToken(token);

    expect(claims.sub).toBe(userId);
    expect(claims.sid).toBe(sessionId);
    expect(claims.exp - claims.iat).toBe(env.AUTH_ACCESS_TOKEN_TTL);
  });

  it("rejects a token signed with a different secret", () => {
    const token = jwt.sign({ sid: sessionId }, "another-secret-value-0123456789abcdef", {
      subject: userId,
      expiresIn: 900,
    });

    expect(() => verifyAccessToken(token)).toThrow();
  });

  it("rejects an expired token", () => {
    const token = jwt.sign({ sid: sessionId }, env.AUTH_ACCESS_TOKEN_SECRET, {
      subject: userId,
      expiresIn: -1,
    });

    expect(() => verifyAccessToken(token)).toThrow();
  });

  it("rejects a token without valid UUID claims", () => {
    const token = jwt.sign({ sid: "not-a-uuid" }, env.AUTH_ACCESS_TOKEN_SECRET, {
      subject: userId,
      expiresIn: 900,
    });

    expect(() => verifyAccessToken(token)).toThrow(/session id/);
  });
});
