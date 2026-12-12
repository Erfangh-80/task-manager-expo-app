import "dotenv/config";
import { z } from "zod";

const APPROVED_ACCESS_TOKEN_TTL_SECONDS = 900;
const TTL_PATTERN = /^(\d+)(s|m|h)$/;

/**
 * Expo's web development server defaults to port 8081. Local development keeps
 * these origins allowed unless CORS_ALLOWED_ORIGINS explicitly overrides them.
 * Production must configure its own origin allowlist.
 */
export const DEFAULT_CORS_ALLOWED_ORIGINS = [
  "http://localhost:8081",
  "http://127.0.0.1:8081",
] as const;

export function parseCorsAllowedOrigins(
  value: string | undefined,
  nodeEnv: string,
): string[] {
  const configured = (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  if (configured.length === 0) {
    if (nodeEnv === "production") {
      throw new Error("CORS_ALLOWED_ORIGINS is required in production");
    }

    return [...DEFAULT_CORS_ALLOWED_ORIGINS];
  }

  return configured.map((origin) => {
    if (origin === "*") {
      throw new Error("CORS_ALLOWED_ORIGINS must not contain a wildcard origin");
    }

    let parsed: URL;

    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("CORS_ALLOWED_ORIGINS contains an invalid origin");
    }

    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.origin !== origin
    ) {
      throw new Error("CORS_ALLOWED_ORIGINS contains an invalid origin");
    }

    return origin;
  });
}

const TTL_MULTIPLIERS: Record<string, number> = {
  s: 1,
  m: 60,
  h: 3600,
};

/**
 * Parses an access-token TTL such as `900s`, `15m`, or `1h` into seconds.
 * Decimal values are rejected on purpose; the value must be an integer with a
 * unit so configuration mistakes fail loudly at startup.
 */
export function parseAccessTokenTtl(value: string): number {
  const match = TTL_PATTERN.exec(value.trim());

  if (!match) {
    throw new Error(
      "AUTH_ACCESS_TOKEN_TTL must be an integer followed by s, m, or h (for example 15m)",
    );
  }

  const amount = Number.parseInt(match[1] ?? "", 10);
  const unit = match[2] ?? "";
  const seconds = amount * (TTL_MULTIPLIERS[unit] ?? 0);

  if (!Number.isSafeInteger(seconds) || seconds <= 0) {
    throw new Error("AUTH_ACCESS_TOKEN_TTL must be greater than zero");
  }

  if (seconds !== APPROVED_ACCESS_TOKEN_TTL_SECONDS) {
    throw new Error("AUTH_ACCESS_TOKEN_TTL must be exactly 15 minutes (900 seconds)");
  }

  return seconds;
}

const accessTokenTtlSchema = z
  .string()
  .default("15m")
  .superRefine((value, ctx) => {
    try {
      parseAccessTokenTtl(value);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        message: error instanceof Error ? error.message : "Invalid access token TTL",
      });
    }
  })
  .transform((value) => parseAccessTokenTtl(value));

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    /**
     * Interface the HTTP server binds to. `0.0.0.0` makes the API reachable
     * from a physical device on the LAN while keeping loopback available.
     * Set `127.0.0.1` to restrict the server to this computer only.
     */
    HOST: z.string().trim().min(1).default("0.0.0.0"),
    DATABASE_URL: z
      .string()
      .min(1, "DATABASE_URL is required")
      .refine(
        (value) => value.startsWith("postgresql://") || value.startsWith("postgres://"),
        "DATABASE_URL must be a PostgreSQL connection string",
      ),
    AUTH_ACCESS_TOKEN_SECRET: z
      .string()
      .min(32, "AUTH_ACCESS_TOKEN_SECRET must be at least 32 characters"),
    AUTH_REFRESH_TOKEN_SECRET: z
      .string()
      .min(32, "AUTH_REFRESH_TOKEN_SECRET must be at least 32 characters"),
    AUTH_ACCESS_TOKEN_TTL: accessTokenTtlSchema,
    CORS_ALLOWED_ORIGINS: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.AUTH_ACCESS_TOKEN_SECRET === value.AUTH_REFRESH_TOKEN_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["AUTH_REFRESH_TOKEN_SECRET"],
        message: "AUTH_REFRESH_TOKEN_SECRET must differ from AUTH_ACCESS_TOKEN_SECRET",
      });
    }

    try {
      parseCorsAllowedOrigins(value.CORS_ALLOWED_ORIGINS, value.NODE_ENV);
    } catch (error) {
      ctx.addIssue({
        code: "custom",
        path: ["CORS_ALLOWED_ORIGINS"],
        message:
          error instanceof Error
            ? error.message
            : "CORS_ALLOWED_ORIGINS is invalid",
      });
    }
  })
  .transform((value) => ({
    ...value,
    CORS_ALLOWED_ORIGINS: parseCorsAllowedOrigins(
      value.CORS_ALLOWED_ORIGINS,
      value.NODE_ENV,
    ),
  }));

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return result.data;
}

export const env = parseEnv();
