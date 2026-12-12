import { z } from "zod";

import { canonicalizeText } from "../categories/canonicalize";
import { isValidDateOnly } from "./task-dates";

export const TITLE_MAX_CODE_POINTS = 200;
export const DESCRIPTION_MAX_CODE_POINTS = 5000;
export const SEARCH_MAX_CODE_POINTS = 100;
export const CATEGORY_IDS_MAX = 100;
export const PAGE_SIZE_DEFAULT = 20;
export const PAGE_SIZE_MAX = 100;

/**
 * Titles are single-line values: reject all C0/C1 controls, line/paragraph
 * separators, and bidi override/isolate controls.
 */
const TITLE_FORBIDDEN_CONTROLS =
  /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

/**
 * Descriptions may contain line breaks, but no other control characters and no
 * bidi override/isolate controls.
 */
const DESCRIPTION_FORBIDDEN_CONTROLS =
  // eslint-disable-next-line no-control-regex -- controls are rejected on purpose
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

const titleSchema = z
  .string()
  .superRefine((value, ctx) => {
    if (TITLE_FORBIDDEN_CONTROLS.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Task title contains invalid characters",
      });
    }
  })
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = Array.from(value).length;

    if (length < 1) {
      ctx.addIssue({ code: "custom", message: "Task title is required" });
    }

    if (length > TITLE_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Task title must be at most ${TITLE_MAX_CODE_POINTS} characters`,
      });
    }

    if (canonicalizeText(value).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Task title must contain a visible character",
      });
    }
  });

const descriptionSchema = z
  .string()
  .superRefine((value, ctx) => {
    if (DESCRIPTION_FORBIDDEN_CONTROLS.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Task description contains invalid characters",
      });
    }
  })
  .transform((value) => {
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .superRefine((value, ctx) => {
    if (value !== null && Array.from(value).length > DESCRIPTION_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Task description must be at most ${DESCRIPTION_MAX_CODE_POINTS} characters`,
      });
    }
  });

const dueDateSchema = z
  .string()
  .refine(isValidDateOnly, "Due date must be a valid YYYY-MM-DD date");

const statusSchema = z.enum(["TODO", "IN_PROGRESS", "DONE"]);
const prioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

const categoryIdsSchema = z
  .array(z.string().uuid("Category id must be a UUID"))
  .max(CATEGORY_IDS_MAX, `At most ${CATEGORY_IDS_MAX} categories are allowed`)
  .transform((ids) => Array.from(new Set(ids)));

const searchSchema = z
  .string()
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    if (Array.from(value).length > SEARCH_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Search query must be at most ${SEARCH_MAX_CODE_POINTS} characters`,
      });
    }
  });

const sortTokens = [
  "default",
  "priority",
  "-priority",
  "dueDate",
  "-dueDate",
  "createdAt",
  "-createdAt",
  "updatedAt",
  "-updatedAt",
  "title",
  "-title",
] as const;

const booleanQuerySchema = z
  .enum(["true", "false"])
  .transform((value) => value === "true");

const pageSchema = z.coerce.number().int().min(1).default(1);
const pageSizeSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(PAGE_SIZE_MAX)
  .default(PAGE_SIZE_DEFAULT);

export const createTaskSchema = z.object({
  title: titleSchema,
  description: descriptionSchema.nullable().optional(),
  status: statusSchema.default("TODO"),
  priority: prioritySchema.default("MEDIUM"),
  dueDate: dueDateSchema.nullable().optional(),
  categoryIds: categoryIdsSchema.default([]),
});

export const updateTaskSchema = z
  .object({
    title: titleSchema.optional(),
    description: descriptionSchema.nullable().optional(),
    status: statusSchema.optional(),
    priority: prioritySchema.optional(),
    dueDate: dueDateSchema.nullable().optional(),
    categoryIds: categoryIdsSchema.optional(),
  })
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "At least one task field is required",
  );

export const listTasksQuerySchema = z
  .object({
    status: statusSchema.optional(),
    priority: prioritySchema.optional(),
    categoryId: z.string().uuid("Category id must be a UUID").optional(),
    dueDate: dueDateSchema.optional(),
    dueFrom: dueDateSchema.optional(),
    dueTo: dueDateSchema.optional(),
    today: booleanQuerySchema.optional(),
    overdue: booleanQuerySchema.optional(),
    q: searchSchema.optional(),
    sort: z.enum(sortTokens).default("default"),
    page: pageSchema,
    pageSize: pageSizeSchema,
  })
  .superRefine((value, ctx) => {
    if (value.today && value.overdue) {
      ctx.addIssue({
        code: "custom",
        message: "today and overdue cannot be combined",
        path: ["overdue"],
      });
    }

    if (value.dueDate && (value.dueFrom || value.dueTo)) {
      ctx.addIssue({
        code: "custom",
        message: "dueDate cannot be combined with dueFrom or dueTo",
        path: ["dueDate"],
      });
    }

    if (value.dueFrom && value.dueTo && value.dueFrom > value.dueTo) {
      ctx.addIssue({
        code: "custom",
        message: "dueFrom must not be after dueTo",
        path: ["dueFrom"],
      });
    }
  });

export const trashTasksQuerySchema = z.object({
  page: pageSchema,
  pageSize: pageSizeSchema,
});

export const taskIdParamsSchema = z.object({
  taskId: z.string().uuid("Task id must be a UUID"),
});

export type CreateTaskSchemaInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskSchemaInput = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;
export type TrashTasksQuery = z.infer<typeof trashTasksQuerySchema>;
