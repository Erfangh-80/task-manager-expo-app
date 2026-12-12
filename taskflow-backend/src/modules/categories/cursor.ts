const CURSOR_VERSION = 1;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface CategoryCursor {
  v: number;
  id: string;
}

export function encodeCursor(id: string): string {
  return Buffer.from(
    JSON.stringify({ v: CURSOR_VERSION, id } satisfies CategoryCursor),
  ).toString("base64url");
}

/**
 * Returns the cursor row id, or null when the cursor is malformed, tampered
 * with, or belongs to an unsupported version. The service turns null into the
 * approved 400 VALIDATION_ERROR response.
 */
export function decodeCursor(raw: string): string | null {
  try {
    const decoded = Buffer.from(raw, "base64url").toString("utf8");
    const parsed = JSON.parse(decoded) as Partial<CategoryCursor> | null;

    if (
      !parsed ||
      parsed.v !== CURSOR_VERSION ||
      typeof parsed.id !== "string" ||
      !UUID_PATTERN.test(parsed.id)
    ) {
      return null;
    }

    return parsed.id;
  } catch {
    return null;
  }
}
