import type { Request, RequestHandler } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface AuthRateLimitOptions {
  maxRequests?: number;
  windowMs?: number;
}

const DEFAULT_MAX_REQUESTS = 10;
const DEFAULT_WINDOW_MS = 60_000;
const limiterBuckets = new Set<Map<string, Bucket>>();

/**
 * Clear rate-limit state between independent test cases. The guard keeps this
 * test-only control from changing a running development or production server.
 */
export function resetAuthRateLimitBucketsForTests(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Authentication rate-limit state can only be reset in tests.");
  }

  for (const buckets of limiterBuckets) {
    buckets.clear();
  }
}

function clientAddress(request: Request): string {
  return request.ip || request.socket.remoteAddress || "unknown";
}

/**
 * A small per-process fixed-window limiter for auth routes. It is keyed only
 * by the network client address; account identifiers and request bodies are
 * never used. Multi-process deployments need a shared store before this can be
 * treated as a distributed limit.
 */
export function createAuthRateLimit(
  options: AuthRateLimitOptions = {},
): RequestHandler {
  const maxRequests = options.maxRequests ?? DEFAULT_MAX_REQUESTS;
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const buckets = new Map<string, Bucket>();
  if (process.env.NODE_ENV === "test") {
    limiterBuckets.add(buckets);
  }
  let nextPruneAt = 0;

  return (request, response, next) => {
    const now = Date.now();

    if (now >= nextPruneAt) {
      for (const [address, bucket] of buckets) {
        if (bucket.resetAt <= now) {
          buckets.delete(address);
        }
      }
      nextPruneAt = now + windowMs;
    }

    const address = clientAddress(request);
    let bucket = buckets.get(address);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(address, bucket);
      next();
      return;
    }

    if (bucket.count >= maxRequests) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      response.setHeader("Retry-After", String(retryAfter));
      response.status(429).json({
        error: {
          code: "TOO_MANY_REQUESTS",
          message: "Too many authentication requests. Please try again later.",
        },
      });
      return;
    }

    bucket.count += 1;
    next();
  };
}
