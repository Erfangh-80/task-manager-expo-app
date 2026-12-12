import type { MessageKey } from "../../i18n";

export const CATEGORY_NAME_MAX_LENGTH = 50;

const FORBIDDEN_NAME_CONTROLS =
  /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

/**
 * Application-side mirror of the server canonicalizer. It is used only for
 * advisory form validation; the server and database remain the authority.
 */
export function canonicalizeCategoryName(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/[\u064A\u0649]/g, "\u06CC")
    .replace(/\u0643/g, "\u06A9")
    .replace(/[\u06F0-\u06F9]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0),
    )
    .replace(/[\u0660-\u0669]/g, (digit) =>
      String(digit.charCodeAt(0) - 0x0660),
    )
    .replace(/[\u064B-\u065F\u0670\u0640\u200C\u200D]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function categoryNameLength(value: string): number {
  return Array.from(value).length;
}

export function validateCategoryName(value: string): MessageKey | null {
  const trimmed = value.trim();
  const length = categoryNameLength(trimmed);

  if (length === 0) {
    return "categories.errors.nameRequired";
  }

  if (length > CATEGORY_NAME_MAX_LENGTH) {
    return "categories.errors.nameTooLong";
  }

  if (FORBIDDEN_NAME_CONTROLS.test(value)) {
    return "categories.errors.nameInvalid";
  }

  if (canonicalizeCategoryName(trimmed).length === 0) {
    return "categories.errors.nameEmpty";
  }

  return null;
}

export function validateCategoryColor(value: string | null): MessageKey | null {
  if (value === null) {
    return null;
  }

  return /^#[0-9A-Fa-f]{6}$/.test(value)
    ? null
    : "categories.errors.colorInvalid";
}
