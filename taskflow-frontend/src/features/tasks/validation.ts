import type { MessageKey } from "../../i18n";
import { canonicalizeCategoryName } from "../categories/validation";
import { parseJalaliDateInput } from "./jalali";

export const TASK_TITLE_MAX_LENGTH = 120;
export const TASK_DESCRIPTION_MAX_LENGTH = 2000;

const TITLE_FORBIDDEN_CONTROLS =
  /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

const DESCRIPTION_FORBIDDEN_CONTROLS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

export function taskTitleLength(value: string): number {
  return Array.from(value.trim()).length;
}

export function taskDescriptionLength(value: string): number {
  return Array.from(value.trim()).length;
}

export function validateTaskTitle(value: string): MessageKey | null {
  const trimmed = value.trim();
  const length = Array.from(trimmed).length;

  if (length === 0) {
    return "tasks.errors.titleRequired";
  }

  if (length > TASK_TITLE_MAX_LENGTH) {
    return "tasks.errors.titleTooLong";
  }

  if (TITLE_FORBIDDEN_CONTROLS.test(value)) {
    return "tasks.errors.titleInvalid";
  }

  if (canonicalizeCategoryName(trimmed).length === 0) {
    return "tasks.errors.titleEmpty";
  }

  return null;
}

export function validateTaskDescription(value: string): MessageKey | null {
  if (DESCRIPTION_FORBIDDEN_CONTROLS.test(value)) {
    return "tasks.errors.descriptionInvalid";
  }

  if (taskDescriptionLength(value) > TASK_DESCRIPTION_MAX_LENGTH) {
    return "tasks.errors.descriptionTooLong";
  }

  return null;
}

export function validateTaskDueDate(value: string): MessageKey | null {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return null;
  }

  return parseJalaliDateInput(trimmed) !== null
    ? null
    : "tasks.errors.dueDateInvalid";
}
