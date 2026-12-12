import { z } from "zod";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hasControlCharacters(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
}

function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const emailSchema = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(254, "Email must be at most 254 characters")
  .refine((value) => !hasControlCharacters(value), "Email contains invalid characters")
  .refine((value) => (value.match(/@/g) ?? []).length === 1, "Email must contain one @")
  .refine((value) => EMAIL_PATTERN.test(value), "Email format is invalid");

const passwordSchema = z.string().superRefine((value, ctx) => {
  const length = Array.from(value).length;

  if (length < 12) {
    ctx.addIssue({ code: "custom", message: "Password must be at least 12 characters" });
  }

  if (length > 128) {
    ctx.addIssue({ code: "custom", message: "Password must be at most 128 characters" });
  }
});

const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required");

const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidTimezone, "Timezone must be a valid IANA timezone");

const deviceSchema = z.object({
  deviceId: z.string().max(128, "deviceId must be at most 128 characters").optional(),
  label: z.string().max(100, "label must be at most 100 characters").optional(),
  platform: z.enum(["ios", "android", "unknown"]).optional(),
  appVersion: z.string().max(32, "appVersion must be at most 32 characters").optional(),
});

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  timezone: timezoneSchema.optional(),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  device: deviceSchema.optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type DeviceInput = z.infer<typeof deviceSchema>;
