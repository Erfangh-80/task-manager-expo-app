import type { RequestHandler } from "express";

import { HttpError } from "../shared/http-error";

function hasRequestBody(contentLength: string | undefined, transferEncoding: string | undefined): boolean {
  const length = contentLength === undefined ? 0 : Number(contentLength);

  return transferEncoding !== undefined || (Number.isFinite(length) && length > 0);
}

export const requireJsonContentType: RequestHandler = (request, _response, next) => {
  if (!hasRequestBody(request.get("content-length"), request.get("transfer-encoding"))) {
    next();
    return;
  }

  const contentType = request.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();

  if (contentType !== "application/json") {
    next(
      new HttpError(
        400,
        "Request body must use application/json",
        "VALIDATION_ERROR",
      ),
    );
    return;
  }

  next();
};
