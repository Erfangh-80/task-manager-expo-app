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

const DISPLAY_NAME_MAX_CODE_POINTS = 50;
const DISPLAY_NAME_FORBIDDEN_CONTROLS =
  /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Display name is required")
  .superRefine((value, ctx) => {
    if (Array.from(value).length > DISPLAY_NAME_MAX_CODE_POINTS) {
      ctx.addIssue({
        code: "custom",
        message: `Display name must be at most ${DISPLAY_NAME_MAX_CODE_POINTS} characters`,
      });
    }

    if (DISPLAY_NAME_FORBIDDEN_CONTROLS.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Display name contains invalid characters",
      });
    }
  });

const timezoneSchema = z
  .string()
  .trim()
  .refine(isValidTimezone, "Timezone must be a valid IANA timezone");

const deviceSchema = z
  .object({
    deviceId: z.string().max(128, "deviceId must be at most 128 characters").optional(),
    label: z.string().max(100, "label must be at most 100 characters").optional(),
    platform: z.enum(["ios", "android", "unknown"]).optional(),
    appVersion: z.string().max(32, "appVersion must be at most 32 characters").optional(),
  })
  .strict();

export const registerSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    displayName: displayNameSchema,
    timezone: timezoneSchema.optional(),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    device: deviceSchema.optional(),
  })
  .strict();

export const passwordChangeSchema = z
  .object({
    currentPassword: passwordSchema,
    newPassword: passwordSchema,
  })
  .strict()
  .superRefine(({ currentPassword, newPassword }, ctx) => {
    if (currentPassword === newPassword) {
      ctx.addIssue({
        code: "custom",
        path: ["newPassword"],
        message: "New password must differ from current password",
      });
    }
  });

export const passwordResetRequestSchema = z
  .object({ email: emailSchema })
  .strict();

export const passwordResetConfirmSchema = z
  .object({
    token: z.string().min(1, "Reset token is required").max(256, "Reset token is too long"),
    newPassword: passwordSchema,
  })
  .strict();

export const refreshRequestSchema = z
  .object({ refreshToken: z.unknown().optional() })
  .strict()
  .default({});

export const logoutRequestSchema = z.object({}).strict().default({});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type PasswordChangeInput = z.infer<typeof passwordChangeSchema>;
export type PasswordResetRequestInput = z.infer<typeof passwordResetRequestSchema>;
export type PasswordResetConfirmInput = z.infer<typeof passwordResetConfirmSchema>;
export type DeviceInput = z.infer<typeof deviceSchema>;
