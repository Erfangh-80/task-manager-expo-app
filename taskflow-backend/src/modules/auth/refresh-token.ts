import crypto from "node:crypto";

const RAW_BYTES = 32;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function generateRawToken(): string {
  return crypto.randomBytes(RAW_BYTES).toString("base64url");
}

export function hashRefreshToken(raw: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(raw).digest("hex");
}

export function generateTokenFamilyId(): string {
  return crypto.randomUUID();
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}
