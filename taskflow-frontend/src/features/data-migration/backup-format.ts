import { validateCategoryColor, validateCategoryName } from "../categories/validation";
import { validateTaskDescription, validateTaskTitle } from "../tasks/validation";
import { canonicalizeText } from "../local-data/canonicalize";

export const PERSONAL_DATA_FORMAT = "taskflow-personal-data" as const;
export const PERSONAL_DATA_FORMAT_VERSION = 1 as const;

export type PersonalDataExportType = "postgresql-migration" | "backup";

export interface PersonalDataRecordCounts {
  categories: number;
  tasks: number;
  activeTasks: number;
  completedTasks: number;
  trashedTasks: number;
  taskCategoryLinks: number;
  notificationInboxItems: number;
  notificationPreferences: number;
}

export interface PersonalDataMetadata {
  source: "taskflow-cloud" | "taskflow-personal";
  recordCounts: PersonalDataRecordCounts;
}

export interface CategoryExportRecord {
  id: string;
  name: string;
  color: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskExportRecord {
  id: string;
  title: string;
  description: string | null;
  status: "TODO" | "IN_PROGRESS" | "DONE";
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  completedAt: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface TaskCategoryLinkExportRecord {
  taskId: string;
  categoryId: string;
  createdAt: string;
}

export interface NotificationPreferencesExportRecord {
  taskRemindersEnabled: boolean;
  reminderTime: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationInboxExportRecord {
  id: string;
  type: "TASK_REMINDER";
  taskId: string;
  taskTitle: string;
  dueDate: string;
  createdAt: string;
  readAt: string | null;
}

export interface PersonalDataPreferences {
  timezone: string;
  locale: "en" | "fa" | null;
  themeMode: "system" | "light" | "dark" | null;
  notifications: NotificationPreferencesExportRecord | null;
}

export interface PersonalDataDocument {
  format: typeof PERSONAL_DATA_FORMAT;
  formatVersion: typeof PERSONAL_DATA_FORMAT_VERSION;
  exportType: PersonalDataExportType;
  exportedAt: string;
  metadata: PersonalDataMetadata;
  preferences: PersonalDataPreferences;
  categories: CategoryExportRecord[];
  tasks: TaskExportRecord[];
  taskCategoryLinks: TaskCategoryLinkExportRecord[];
  notificationInboxItems: NotificationInboxExportRecord[];
}

type RecordObject = Record<string, unknown>;

export class PersonalDataFormatError extends Error {
  constructor(path: string, expectation: string) {
    super(`Invalid Personal Edition data at ${path}: ${expectation}`);
    this.name = "PersonalDataFormatError";
  }
}

function fail(path: string, expectation: string): never {
  throw new PersonalDataFormatError(path, expectation);
}

function record(value: unknown, path: string, allowedKeys: readonly string[]): RecordObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected an object");
  }

  const candidate = value as RecordObject;
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(candidate)) {
    if (!allowed.has(key)) fail(`${path}.${key}`, "unknown or sensitive field");
  }
  return candidate;
}

function hasOwn(value: RecordObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function stringValue(value: unknown, path: string, minimumLength = 1): string {
  if (typeof value !== "string" || value.trim().length < minimumLength) {
    fail(path, `expected a string with at least ${minimumLength} characters`);
  }
  return value as string;
}

function nullableString(value: unknown, path: string): string | null {
  return value === null ? null : stringValue(value, path, 0);
}

function integerValue(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    fail(path, "expected a non-negative safe integer");
  }
  return value as number;
}

function booleanValue(value: unknown, path: string): boolean {
  if (typeof value !== "boolean") fail(path, "expected a boolean");
  return value as boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function uuidValue(value: unknown, path: string): string {
  const id = stringValue(value, path);
  if (!UUID_PATTERN.test(id)) fail(path, "expected a UUID");
  return id.toLowerCase();
}

function dateOnlyValue(value: unknown, path: string): string {
  const date = stringValue(value, path);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(path, "expected an ISO Gregorian DATE-only value");
  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  parsed.setUTCHours(0, 0, 0, 0);
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    fail(path, "invalid Gregorian date");
  }
  return date;
}

function timestampValue(value: unknown, path: string): string {
  const timestamp = stringValue(value, path);
  if (!TIMESTAMP_PATTERN.test(timestamp)) fail(path, "expected an ISO timestamp with timezone");
  dateOnlyValue(timestamp.slice(0, 10), path);
  const hour = Number(timestamp.slice(11, 13));
  const minute = Number(timestamp.slice(14, 16));
  const second = Number(timestamp.slice(17, 19));
  if (hour > 23 || minute > 59 || second > 59) fail(path, "invalid timestamp time");
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) fail(path, "invalid timestamp");
  return timestamp;
}

function enumValue<const T extends readonly string[]>(
  value: unknown,
  path: string,
  values: T,
): T[number] {
  if (typeof value !== "string" || !values.includes(value)) {
    fail(path, `expected one of ${values.join(", ")}`);
  }
  return value as T[number];
}

function timezoneValue(value: unknown, path: string): string {
  const timezone = stringValue(value, path);
  try {
    new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date(0));
  } catch {
    fail(path, "expected a valid IANA timezone");
  }
  return timezone;
}

function parseCategory(value: unknown, index: number): CategoryExportRecord {
  const path = `categories[${index}]`;
  const item = record(value, path, ["id", "name", "color", "createdAt", "updatedAt"]);
  for (const key of ["id", "name", "color", "createdAt", "updatedAt"]) {
    if (!hasOwn(item, key)) fail(`${path}.${key}`, "required field is missing");
  }
  const name = stringValue(item.name, `${path}.name`);
  const color = nullableString(item.color, `${path}.color`);
  if (validateCategoryName(name)) fail(`${path}.name`, "invalid category name");
  if (validateCategoryColor(color)) fail(`${path}.color`, "invalid category color");
  return {
    id: uuidValue(item.id, `${path}.id`),
    name,
    color,
    createdAt: timestampValue(item.createdAt, `${path}.createdAt`),
    updatedAt: timestampValue(item.updatedAt, `${path}.updatedAt`),
  };
}

function parseTask(value: unknown, index: number): TaskExportRecord {
  const path = `tasks[${index}]`;
  const keys = [
    "id", "title", "description", "status", "priority", "completedAt", "dueDate",
    "createdAt", "updatedAt", "deletedAt",
  ];
  const item = record(value, path, keys);
  for (const key of keys) {
    if (!hasOwn(item, key)) fail(`${path}.${key}`, "required field is missing");
  }
  const title = stringValue(item.title, `${path}.title`);
  const description = nullableString(item.description, `${path}.description`);
  if (validateTaskTitle(title)) fail(`${path}.title`, "invalid task title");
  if (validateTaskDescription(description ?? "")) fail(`${path}.description`, "invalid task description");
  const status = enumValue(item.status, `${path}.status`, ["TODO", "IN_PROGRESS", "DONE"] as const);
  const completedAt = item.completedAt === null
    ? null
    : timestampValue(item.completedAt, `${path}.completedAt`);
  if ((status === "DONE") !== (completedAt !== null)) {
    fail(`${path}.completedAt`, "completion timestamp must agree with DONE status");
  }

  return {
    id: uuidValue(item.id, `${path}.id`),
    title,
    description,
    status,
    priority: enumValue(item.priority, `${path}.priority`, ["LOW", "MEDIUM", "HIGH", "URGENT"] as const),
    completedAt,
    dueDate: item.dueDate === null ? null : dateOnlyValue(item.dueDate, `${path}.dueDate`),
    createdAt: timestampValue(item.createdAt, `${path}.createdAt`),
    updatedAt: timestampValue(item.updatedAt, `${path}.updatedAt`),
    deletedAt: item.deletedAt === null ? null : timestampValue(item.deletedAt, `${path}.deletedAt`),
  };
}

function parseTaskCategoryLink(value: unknown, index: number): TaskCategoryLinkExportRecord {
  const path = `taskCategoryLinks[${index}]`;
  const keys = ["taskId", "categoryId", "createdAt"];
  const item = record(value, path, keys);
  for (const key of keys) {
    if (!hasOwn(item, key)) fail(`${path}.${key}`, "required field is missing");
  }
  return {
    taskId: uuidValue(item.taskId, `${path}.taskId`),
    categoryId: uuidValue(item.categoryId, `${path}.categoryId`),
    createdAt: timestampValue(item.createdAt, `${path}.createdAt`),
  };
}

function parseNotificationPreferences(value: unknown): NotificationPreferencesExportRecord {
  const path = "preferences.notifications";
  const keys = ["taskRemindersEnabled", "reminderTime", "createdAt", "updatedAt"];
  const item = record(value, path, keys);
  for (const key of keys) {
    if (!hasOwn(item, key)) fail(`${path}.${key}`, "required field is missing");
  }
  const reminderTime = stringValue(item.reminderTime, `${path}.reminderTime`);
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) {
    fail(`${path}.reminderTime`, "expected a 24-hour HH:mm time");
  }
  return {
    taskRemindersEnabled: booleanValue(item.taskRemindersEnabled, `${path}.taskRemindersEnabled`),
    reminderTime,
    createdAt: timestampValue(item.createdAt, `${path}.createdAt`),
    updatedAt: timestampValue(item.updatedAt, `${path}.updatedAt`),
  };
}

function parseNotificationInboxItem(value: unknown, index: number): NotificationInboxExportRecord {
  const path = `notificationInboxItems[${index}]`;
  const keys = ["id", "type", "taskId", "taskTitle", "dueDate", "createdAt", "readAt"];
  const item = record(value, path, keys);
  for (const key of keys) {
    if (!hasOwn(item, key)) fail(`${path}.${key}`, "required field is missing");
  }
  return {
    id: uuidValue(item.id, `${path}.id`),
    type: enumValue(item.type, `${path}.type`, ["TASK_REMINDER"] as const),
    taskId: uuidValue(item.taskId, `${path}.taskId`),
    taskTitle: stringValue(item.taskTitle, `${path}.taskTitle`),
    dueDate: dateOnlyValue(item.dueDate, `${path}.dueDate`),
    createdAt: timestampValue(item.createdAt, `${path}.createdAt`),
    readAt: item.readAt === null ? null : timestampValue(item.readAt, `${path}.readAt`),
  };
}

function parseCounts(value: unknown): PersonalDataRecordCounts {
  const keys: (keyof PersonalDataRecordCounts)[] = [
    "categories", "tasks", "activeTasks", "completedTasks", "trashedTasks",
    "taskCategoryLinks", "notificationInboxItems", "notificationPreferences",
  ];
  const item = record(value, "metadata.recordCounts", keys);
  const counts = {} as PersonalDataRecordCounts;
  for (const key of keys) {
    if (!hasOwn(item, key)) fail(`metadata.recordCounts.${key}`, "required field is missing");
    counts[key] = integerValue(item[key], `metadata.recordCounts.${key}`);
  }
  return counts;
}

function assertUnique(values: string[], path: string): void {
  if (new Set(values).size !== values.length) fail(path, "duplicate IDs or relationships");
}

function validateCounts(document: Omit<PersonalDataDocument, "metadata">, counts: PersonalDataRecordCounts): void {
  const actual: PersonalDataRecordCounts = {
    categories: document.categories.length,
    tasks: document.tasks.length,
    activeTasks: document.tasks.filter((task) => task.deletedAt === null).length,
    completedTasks: document.tasks.filter((task) => task.status === "DONE").length,
    trashedTasks: document.tasks.filter((task) => task.deletedAt !== null).length,
    taskCategoryLinks: document.taskCategoryLinks.length,
    notificationInboxItems: document.notificationInboxItems.length,
    notificationPreferences: document.preferences.notifications ? 1 : 0,
  };
  for (const key of Object.keys(actual) as (keyof PersonalDataRecordCounts)[]) {
    if (counts[key] !== actual[key]) fail(`metadata.recordCounts.${key}`, `expected ${actual[key]} from the actual records`);
  }
}

export function parsePersonalDataJson(json: string): PersonalDataDocument {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    return fail("$", "invalid JSON");
  }

  const topLevelKeys = [
    "format", "formatVersion", "exportType", "exportedAt", "metadata", "preferences",
    "categories", "tasks", "taskCategoryLinks", "notificationInboxItems",
  ];
  const root = record(value, "$", topLevelKeys);
  for (const key of topLevelKeys) {
    if (!hasOwn(root, key)) fail(`$.${key}`, "required field is missing");
  }
  if (root.format !== PERSONAL_DATA_FORMAT) fail("$.format", `expected ${PERSONAL_DATA_FORMAT}`);
  if (root.formatVersion !== PERSONAL_DATA_FORMAT_VERSION) fail("$.formatVersion", "unsupported version");
  const exportType = enumValue(root.exportType, "$.exportType", ["postgresql-migration", "backup"] as const);
  const exportedAt = timestampValue(root.exportedAt, "$.exportedAt");

  const metadataValue = record(root.metadata, "metadata", ["source", "recordCounts"]);
  if (!hasOwn(metadataValue, "source") || !hasOwn(metadataValue, "recordCounts")) {
    fail("metadata", "source and recordCounts are required");
  }
  const source = enumValue(metadataValue.source, "metadata.source", ["taskflow-cloud", "taskflow-personal"] as const);
  if ((exportType === "postgresql-migration") !== (source === "taskflow-cloud")) {
    fail("metadata.source", "source does not match exportType");
  }
  const metadata: PersonalDataMetadata = { source, recordCounts: parseCounts(metadataValue.recordCounts) };

  const preferenceKeys = ["timezone", "locale", "themeMode", "notifications"];
  const preferenceValue = record(root.preferences, "preferences", preferenceKeys);
  for (const key of preferenceKeys) {
    if (!hasOwn(preferenceValue, key)) fail(`preferences.${key}`, "required field is missing");
  }
  const preferences: PersonalDataPreferences = {
    timezone: timezoneValue(preferenceValue.timezone, "preferences.timezone"),
    locale: preferenceValue.locale === null
      ? null
      : enumValue(preferenceValue.locale, "preferences.locale", ["en", "fa"] as const),
    themeMode: preferenceValue.themeMode === null
      ? null
      : enumValue(preferenceValue.themeMode, "preferences.themeMode", ["system", "light", "dark"] as const),
    notifications: preferenceValue.notifications === null
      ? null
      : parseNotificationPreferences(preferenceValue.notifications),
  };

  const arrayValue = (key: string): unknown[] => {
    const items = root[key];
    if (!Array.isArray(items)) fail(key, "expected an array");
    return items as unknown[];
  };
  const categories = arrayValue("categories").map(parseCategory);
  const tasks = arrayValue("tasks").map(parseTask);
  const taskCategoryLinks = arrayValue("taskCategoryLinks").map(parseTaskCategoryLink);
  const notificationInboxItems = arrayValue("notificationInboxItems").map(parseNotificationInboxItem);

  assertUnique(categories.map(({ id }) => id), "categories");
  assertUnique(categories.map(({ name }) => canonicalizeText(name)), "categories names");
  assertUnique(tasks.map(({ id }) => id), "tasks");
  assertUnique(notificationInboxItems.map(({ id }) => id), "notificationInboxItems");
  assertUnique(
    notificationInboxItems.map(({ taskId, dueDate }) => `${taskId}:${dueDate}`),
    "notificationInboxItems task and due-date relationships",
  );
  assertUnique(taskCategoryLinks.map(({ taskId, categoryId }) => `${taskId}:${categoryId}`), "taskCategoryLinks");

  const categoryIds = new Set(categories.map(({ id }) => id));
  const taskIds = new Set(tasks.map(({ id }) => id));
  for (const [index, link] of taskCategoryLinks.entries()) {
    if (!taskIds.has(link.taskId)) fail(`taskCategoryLinks[${index}].taskId`, "broken task reference");
    if (!categoryIds.has(link.categoryId)) fail(`taskCategoryLinks[${index}].categoryId`, "broken category reference");
  }
  const withoutMetadata = {
    format: PERSONAL_DATA_FORMAT,
    formatVersion: PERSONAL_DATA_FORMAT_VERSION,
    exportType,
    exportedAt,
    preferences,
    categories,
    tasks,
    taskCategoryLinks,
    notificationInboxItems,
  };
  validateCounts(withoutMetadata, metadata.recordCounts);
  return { ...withoutMetadata, metadata };
}

export function serializePersonalData(document: PersonalDataDocument): string {
  const validated = parsePersonalDataJson(JSON.stringify(document));
  return `${JSON.stringify(validated, null, 2)}\n`;
}
