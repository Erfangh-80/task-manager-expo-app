import jwt from "jsonwebtoken";

import { env } from "../../config/env";
import { isUuid } from "./refresh-token";

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  iat: number;
  exp: number;
}

export interface AccessTokenInput {
  userId: string;
  sessionId: string;
}

export function signAccessToken(input: AccessTokenInput): string {
  return jwt.sign({ sid: input.sessionId }, env.AUTH_ACCESS_TOKEN_SECRET, {
    algorithm: "HS256",
    subject: input.userId,
    expiresIn: env.AUTH_ACCESS_TOKEN_TTL,
  });
}

export function verifyAccessToken(token: string): AccessTokenClaims {
  const payload = jwt.verify(token, env.AUTH_ACCESS_TOKEN_SECRET, {
    algorithms: ["HS256"],
  });

  if (typeof payload === "string") {
    throw new Error("Unexpected JWT payload");
  }

  if (!isUuid(payload.sub) || !isUuid(payload.sid)) {
    throw new Error("JWT is missing a valid subject or session id");
  }

  if (typeof payload.iat !== "number" || typeof payload.exp !== "number") {
    throw new Error("JWT is missing issued-at or expiry claims");
  }

  return {
    sub: payload.sub,
    sid: payload.sid,
    iat: payload.iat,
    exp: payload.exp,
  };
}
