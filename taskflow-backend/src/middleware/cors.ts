import type { RequestHandler, Response } from "express";

const ALLOWED_METHODS = "GET,POST,OPTIONS";
const ALLOWED_HEADERS = "Accept, Authorization, Content-Type";
const MAX_AGE_SECONDS = "600";

function forbiddenOrigin(response: Response): void {
  response.status(403).json({
    error: {
      code: "FORBIDDEN",
      message: "Origin is not allowed",
    },
  });
}

/**
 * Explicit origin allowlist CORS middleware. Requests without an Origin header
 * (native apps, server-to-server, health checks) are unaffected. The middleware
 * deliberately does not enable credentials: auth uses an Authorization header,
 * and credentials combined with wildcards are unsafe.
 */
export function createCorsMiddleware(
  allowedOrigins: readonly string[],
): RequestHandler {
  const allowed = new Set(allowedOrigins);

  return (request, response, next) => {
    const origin = request.headers.origin;

    // Even rejected responses vary by Origin so shared caches cannot reuse a
    // response that was generated for a different origin.
    response.vary("Origin");

    if (typeof origin !== "string" || origin.length === 0) {
      next();
      return;
    }

    const isAllowed = allowed.has(origin);

    if (isAllowed) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Access-Control-Allow-Methods", ALLOWED_METHODS);
      response.setHeader("Access-Control-Allow-Headers", ALLOWED_HEADERS);
      response.setHeader("Access-Control-Max-Age", MAX_AGE_SECONDS);
    }

    if (request.method === "OPTIONS") {
      if (isAllowed) {
        response.status(204).end();
      } else {
        forbiddenOrigin(response);
      }
      return;
    }

    if (!isAllowed) {
      forbiddenOrigin(response);
      return;
    }

    next();
  };
}
