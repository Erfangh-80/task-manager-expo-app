import type { MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api-client";

export type AuthFieldName = "email" | "password" | "displayName" | "timezone";

export interface ServerValidationMapping {
  fieldErrors: Partial<Record<AuthFieldName, MessageKey>>;
  formError: MessageKey | null;
}

const FIELD_MESSAGES: Record<AuthFieldName, MessageKey> = {
  email: "auth.errors.emailInvalid",
  password: "auth.errors.passwordLength",
  displayName: "auth.errors.displayNameRequired",
  timezone: "auth.errors.timezoneInvalid",
};

interface ValidationIssue {
  path?: unknown;
}

function isAuthFieldName(value: unknown): value is AuthFieldName {
  return (
    value === "email" ||
    value === "password" ||
    value === "displayName" ||
    value === "timezone"
  );
}

function readIssues(details: unknown): ValidationIssue[] | null {
  if (typeof details !== "object" || details === null) {
    return null;
  }

  const issues = (details as { issues?: unknown }).issues;

  return Array.isArray(issues) ? (issues as ValidationIssue[]) : null;
}

/**
 * Maps the server's structured `VALIDATION_ERROR` paths to local fields. The
 * server message is never displayed; only stable codes and paths are used.
 */
export function mapServerValidationError(
  error: unknown,
): ServerValidationMapping | null {
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_ERROR") {
    return null;
  }

  const issues = readIssues(error.details) ?? [];
  const fieldErrors: Partial<Record<AuthFieldName, MessageKey>> = {};

  for (const issue of issues) {
    const path = issue.path;

    if (!Array.isArray(path)) {
      continue;
    }

    const [field] = path as unknown[];
    if (isAuthFieldName(field)) {
      fieldErrors[field] ??= FIELD_MESSAGES[field];
    }
  }

  return {
    fieldErrors,
    formError:
      Object.keys(fieldErrors).length === 0 ? "auth.errors.validation" : null,
  };
}
