import type { MessageKey } from "../../i18n";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

export function validateEmail(value: string): MessageKey | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return "auth.errors.emailRequired";
  }

  if (
    trimmed.length > 254 ||
    hasControlCharacters(trimmed) ||
    (trimmed.match(/@/g) ?? []).length !== 1 ||
    !EMAIL_PATTERN.test(trimmed)
  ) {
    return "auth.errors.emailInvalid";
  }

  return null;
}

export function validatePassword(value: string): MessageKey | null {
  if (!value) {
    return "auth.errors.passwordRequired";
  }

  const length = Array.from(value).length;

  if (length < 12 || length > 128) {
    return "auth.errors.passwordLength";
  }

  return null;
}

export const DEFAULT_TIMEZONE = "Asia/Tehran";

export function validateTimezone(value: string): MessageKey | null {
  const timezone = value.trim();

  if (!timezone) {
    return null;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(0);
    return null;
  } catch {
    return "auth.errors.timezoneInvalid";
  }
}

export const DISPLAY_NAME_MAX_LENGTH = 50;

export function validateDisplayName(value: string): MessageKey | null {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return "auth.errors.displayNameRequired";
  }

  return Array.from(trimmed).length > DISPLAY_NAME_MAX_LENGTH
    ? "auth.errors.displayNameTooLong"
    : null;
}
