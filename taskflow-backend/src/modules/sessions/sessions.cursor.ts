import type { SessionCursor } from "./sessions.types";

const CURSOR_VERSION = 1;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface EncodedSessionCursor extends SessionCursor {
  v: number;
}

export function encodeSessionCursor(cursor: SessionCursor): string {
  return Buffer.from(
    JSON.stringify({ v: CURSOR_VERSION, ...cursor } satisfies EncodedSessionCursor),
  ).toString("base64url");
}

/** Returns null for malformed, tampered, or unsupported cursors. */
export function decodeSessionCursor(raw: string): SessionCursor | null {
  try {
    const parsed = JSON.parse(
      Buffer.from(raw, "base64url").toString("utf8"),
    ) as Partial<EncodedSessionCursor> | null;

    if (
      !parsed ||
      parsed.v !== CURSOR_VERSION ||
      typeof parsed.id !== "string" ||
      !UUID_PATTERN.test(parsed.id) ||
      typeof parsed.lastSeenAt !== "string"
    ) {
      return null;
    }

    const timestamp = new Date(parsed.lastSeenAt);

    if (
      Number.isNaN(timestamp.getTime()) ||
      timestamp.toISOString() !== parsed.lastSeenAt
    ) {
      return null;
    }

    return { id: parsed.id, lastSeenAt: parsed.lastSeenAt };
  } catch {
    return null;
  }
}
