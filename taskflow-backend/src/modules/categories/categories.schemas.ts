import { z } from "zod";

import { canonicalizeText } from "./canonicalize";

export const NAME_MAX_CODE_POINTS = 40;
export const SEARCH_MAX_CODE_POINTS = 100;

/**
 * Reject C0/C1 controls, line/paragraph separators, and bidi override/isolate
 * controls. ZWNJ/ZWJ remain allowed because they are legitimate Persian text.
 */
const FORBIDDEN_NAME_CONTROLS =
  /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

const nameSchema = z
  .string()
  .superRefine((value, ctx) => {
    // Check the raw value before trimming: U+2028/U+2029 are JavaScript
    // whitespace and would otherwise be silently stripped from the edges.
    if (FORBIDDEN_NAME_CONTROLS.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Category name contains invalid characters",
      });
    }
  })
  .transform((value) => value.trim())
  .superRefine((value, ctx) => {
    const length = Array.from(value).length;

    if (length < 1) {
      ctx.addIssue({ code: "custom", message: "Category name is required" });
    }

    if (length > NAME_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Category name must be at most ${NAME_MAX_CODE_POINTS} characters`,
      });
    }

    if (canonicalizeText(value).length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Category name must contain a visible character",
      });
    }
  });

const colorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, "Color must be a #RRGGBB value")
  .transform((value) => value.toUpperCase());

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

export const createCategorySchema = z
  .object({
    name: nameSchema,
    color: colorSchema.optional(),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    name: nameSchema.optional(),
    color: colorSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) => value.name !== undefined || value.color !== undefined,
    "At least one of name or color is required",
  );

export const listCategoriesQuerySchema = z
  .object({
    q: searchSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).optional(),
  })
  .strict();

export const categoryParamsSchema = z
  .object({
    categoryId: z.string().uuid("Category id must be a UUID"),
  })
  .strict();

export const listCategoryTasksQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(25),
  })
  .strict();

export type CreateCategorySchemaInput = z.infer<typeof createCategorySchema>;
export type UpdateCategorySchemaInput = z.infer<typeof updateCategorySchema>;
