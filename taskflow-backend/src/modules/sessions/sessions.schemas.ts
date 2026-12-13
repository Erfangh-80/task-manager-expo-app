import { z } from "zod";

import { SESSION_STATUSES } from "./sessions.types";

export const MAX_SESSION_PAGE_SIZE = 50;

export const listSessionsQuerySchema = z
  .object({
    status: z.enum(SESSION_STATUSES).default("active"),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .default(20)
      .transform((value) => Math.min(value, MAX_SESSION_PAGE_SIZE)),
    cursor: z.string().min(1).optional(),
  })
  .strict();

export const sessionParamsSchema = z
  .object({ sessionId: z.string().uuid("Session id must be a UUID") })
  .strict();

export const sessionActionBodySchema = z.object({}).strict().default({});

export type ListSessionsQuery = z.output<typeof listSessionsQuerySchema>;
