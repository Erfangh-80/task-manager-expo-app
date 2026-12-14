import crypto from "node:crypto";

const PASSWORD_RESET_TOKEN_BYTES = 32;

/** A reset token has 256 bits of cryptographic entropy and URL-safe encoding. */
export function generatePasswordResetToken(): string {
  return crypto.randomBytes(PASSWORD_RESET_TOKEN_BYTES).toString("base64url");
}

/**
 * A high-entropy random token can be stored as a SHA-256 digest without a
 * separate password-style salt or secret. Only the digest is persisted.
 */
export function hashPasswordResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function buildPasswordResetUrl(baseUrl: string, rawToken: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("token", rawToken);
  return url.toString();
}
