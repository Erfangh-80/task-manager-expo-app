import type { MessageKey } from "../../i18n";
import { ApiError } from "../../lib/api-client";

export function taskErrorKey(error: unknown): MessageKey {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "VALIDATION_ERROR":
        return "tasks.errors.validation";
      case "NOT_FOUND":
        return "tasks.errors.notFound";
      case "UNAUTHORIZED":
        return "auth.errors.sessionExpired";
      default:
        return "tasks.errors.generic";
    }
  }

  if (error instanceof TypeError) {
    return "tasks.errors.network";
  }

  return "tasks.errors.generic";
}

export type TaskFieldName =
  | "title"
  | "description"
  | "status"
  | "priority"
  | "dueDate"
  | "categoryIds";

export interface TaskValidationMapping {
  fieldErrors: Partial<Record<TaskFieldName, MessageKey>>;
  formError: MessageKey | null;
}

interface ValidationIssue {
  path?: unknown;
}

const FIELD_MESSAGES: Record<TaskFieldName, MessageKey> = {
  title: "tasks.errors.titleRequired",
  description: "tasks.errors.descriptionInvalid",
  status: "tasks.errors.validation",
  priority: "tasks.errors.validation",
  dueDate: "tasks.errors.dueDateInvalid",
  categoryIds: "tasks.errors.categoryInvalid",
};

function isTaskFieldName(value: unknown): value is TaskFieldName {
  return typeof value === "string" && value in FIELD_MESSAGES;
}

function readIssues(details: unknown): ValidationIssue[] | null {
  if (typeof details !== "object" || details === null) {
    return null;
  }

  const issues = (details as { issues?: unknown }).issues;

  return Array.isArray(issues) ? (issues as ValidationIssue[]) : null;
}

export function mapTaskValidationError(
  error: unknown,
): TaskValidationMapping | null {
  if (!(error instanceof ApiError) || error.code !== "VALIDATION_ERROR") {
    return null;
  }

  const issues = readIssues(error.details) ?? [];
  const fieldErrors: Partial<Record<TaskFieldName, MessageKey>> = {};

  for (const issue of issues) {
    if (!Array.isArray(issue.path)) {
      continue;
    }

    const [field] = issue.path as unknown[];

    if (isTaskFieldName(field)) {
      fieldErrors[field] ??= FIELD_MESSAGES[field];
    }
  }

  return {
    fieldErrors,
    formError:
      Object.keys(fieldErrors).length === 0
        ? "tasks.errors.validation"
        : null,
  };
}
