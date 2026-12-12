import { env } from "../config/env";
import { ApiError } from "./api-error";

export { ApiError };

export interface ApiRequestInit extends RequestInit {
  accessToken?: string;
}

async function readError(response: Response): Promise<ApiError> {
  let code = "UNKNOWN_ERROR";
  let message = `Request failed with status ${response.status}`;
  let details: unknown;

  try {
    const body = (await response.json()) as {
      error?: { code?: string; message?: string; details?: unknown };
    };

    if (body?.error) {
      code = body.error.code ?? code;
      message = body.error.message ?? message;
      details = body.error.details;
    }
  } catch {
    // A non-JSON error body is treated as an unknown error with the HTTP status.
  }

  return new ApiError(response.status, code, message, details);
}

/**
 * Typed JSON client for the TaskFlow HTTP API. It parses the approved error
 * envelope and never logs headers, bodies, tokens, or passwords.
 */
export async function apiRequest<T>(
  path: string,
  init: ApiRequestInit = {},
): Promise<T> {
  const { accessToken, ...requestInit } = init;
  const url = `${env.apiBaseUrl}/${path.replace(/^\/+/, "")}`;
  const headers = new Headers(requestInit.headers);

  headers.set("Accept", "application/json");
  if (requestInit.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(url, { ...requestInit, headers });

  if (!response.ok) {
    throw await readError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
