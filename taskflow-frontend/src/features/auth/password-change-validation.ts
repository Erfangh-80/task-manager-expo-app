import type { MessageKey } from "../../i18n";
import { validatePassword } from "./validation";

export interface PasswordChangeFields {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export interface PasswordChangeFieldErrors {
  currentPassword: MessageKey | null;
  newPassword: MessageKey | null;
  confirmPassword: MessageKey | null;
}

/** Keeps the approved password policy in parity with the backend. */
export function validatePasswordChange(
  fields: PasswordChangeFields,
): PasswordChangeFieldErrors {
  const currentPassword = validatePassword(fields.currentPassword);
  const newPassword = validatePassword(fields.newPassword);
  const confirmationPassword = fields.confirmPassword
    ? validatePassword(fields.confirmPassword)
    : "auth.passwordChange.errors.confirmRequired";

  return {
    currentPassword,
    newPassword:
      newPassword ??
      (fields.newPassword === fields.currentPassword
        ? "auth.passwordChange.errors.sameAsCurrent"
        : null),
    confirmPassword:
      confirmationPassword ??
      (!fields.confirmPassword
        ? "auth.passwordChange.errors.confirmRequired"
        : fields.confirmPassword !== fields.newPassword
          ? "auth.passwordChange.errors.confirmMismatch"
          : null),
  };
}
