import type { MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api-client";

export function categoryErrorKey(error: unknown): MessageKey {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "CATEGORY_NAME_TAKEN":
        return "categories.errors.nameTaken";
      case "VALIDATION_ERROR":
        return "categories.errors.validation";
      case "NOT_FOUND":
        return "categories.errors.notFound";
      case "UNAUTHORIZED":
        return "auth.errors.sessionExpired";
      default:
        return "categories.errors.generic";
    }
  }

  if (error instanceof TypeError) {
    return "categories.errors.network";
  }

  return "categories.errors.generic";
}

export type CategoryFieldName = "name" | "color";

export interface CategoryValidationMapping {
  fieldErrors: Partial<Record<CategoryFieldName, MessageKey>>;
  formError: MessageKey | null;
}

interface ValidationIssue {
  path?: unknown;
}

const FIELD_MESSAGES: Record<CategoryFieldName, MessageKey> = {
  name: "categories.errors.nameRequired",
  color: "categories.errors.colorInvalid",
};

function isCategoryFieldName(value: unknown): value is CategoryFieldName {
  return value === "name" || value === "color";
}

function readIssues(details: unknown): ValidationIssue[] | null {
  if (typeof details !== "object" || details === null) {
    return null;
  }

  const issues = (details as { issues?: unknown }).issues;

  return Array.isArray(issues) ? (issues as ValidationIssue[]) : null;
}

/**
 * Maps the server's structured `VALIDATION_ERROR` paths to category form
 * fields. Server messages are never displayed; only stable paths are used.
 */
export function mapCategoryValidationError(
  error: unknown,
): CategoryValidationMapping | null {
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_ERROR") {
    return null;
  }

  const issues = readIssues(error.details) ?? [];
  const fieldErrors: Partial<Record<CategoryFieldName, MessageKey>> = {};

  for (const issue of issues) {
    const path = issue.path;

    if (!Array.isArray(path)) {
      continue;
    }

    const [field] = path as unknown[];

    if (isCategoryFieldName(field)) {
      fieldErrors[field] ??= FIELD_MESSAGES[field];
    }
  }

  return {
    fieldErrors,
    formError:
      Object.keys(fieldErrors).length === 0
        ? "categories.errors.validation"
        : null,
  };
}
