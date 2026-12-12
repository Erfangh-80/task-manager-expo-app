import type { RequestHandler } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface TaskRateLimitOptions {
  max?: number;
  windowMs?: number;
  now?: () => number;
}

export const TASK_MUTATION_LIMIT = 60;
export const TASK_MUTATION_WINDOW_MS = 60_000;

/**
 * Per-process fixed-window budget shared by authenticated task mutations.
 * Multi-process deployments must use a shared store to enforce a global limit.
 */
export function createTaskRateLimit(
  options: TaskRateLimitOptions = {},
): RequestHandler {
  const max = options.max ?? TASK_MUTATION_LIMIT;
  const windowMs = options.windowMs ?? TASK_MUTATION_WINDOW_MS;
  const now = options.now ?? Date.now;
  const buckets = new Map<string, Bucket>();
  let nextPruneAt = 0;

  return (request, response, next) => {
    const userId = request.auth?.userId;

    if (!userId) {
      response.status(401).json({
        error: {
          code: "UNAUTHORIZED",
          message: "Unauthorized",
        },
      });
      return;
    }

    const currentTime = now();

    if (currentTime >= nextPruneAt) {
      for (const [id, bucket] of buckets) {
        if (bucket.resetAt <= currentTime) {
          buckets.delete(id);
        }
      }
      nextPruneAt = currentTime + windowMs;
    }

    let bucket = buckets.get(userId);

    if (!bucket || bucket.resetAt <= currentTime) {
      bucket = { count: 1, resetAt: currentTime + windowMs };
      buckets.set(userId, bucket);
      next();
      return;
    }

    if (bucket.count >= max) {
      const retryAfter = Math.max(
        1,
        Math.ceil((bucket.resetAt - currentTime) / 1000),
      );
      response.setHeader("Retry-After", String(retryAfter));
      response.status(429).json({
        error: {
          code: "TOO_MANY_REQUESTS",
          message: "Too many task mutations. Please try again later.",
        },
      });
      return;
    }

    bucket.count += 1;
    next();
  };
}
