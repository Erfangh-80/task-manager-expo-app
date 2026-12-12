import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

import { HttpError } from "../shared/http-error";

interface BodyParserError extends Error {
  type?: string;
  status?: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return (
    error instanceof Error &&
    typeof (error as BodyParserError).type === "string" &&
    typeof (error as BodyParserError).status === "number"
  );
}

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: {
          issues: error.issues.map((issue) => ({
            path: issue.path,
            code: issue.code,
            message: issue.message,
          })),
        },
      },
    });
    return;
  }

  if (isBodyParserError(error) && error.type?.startsWith("entity.")) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request body could not be parsed",
      },
    });
    return;
  }

  const isKnownError = error instanceof HttpError;
  const statusCode = isKnownError ? error.statusCode : 500;

  if (statusCode >= 500) {
    console.error("[taskflow-backend] unhandled request error", error);
  }

  response.status(statusCode).json({
    error: {
      code: isKnownError ? error.code : "INTERNAL_SERVER_ERROR",
      message: isKnownError ? error.message : "Internal server error",
      ...(isKnownError && error.details !== undefined
        ? { details: error.details }
        : {}),
    },
  });
};
