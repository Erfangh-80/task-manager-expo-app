import type { MessageKey } from "../../i18n";
import { validateEmail, validatePassword } from "./validation";

export interface PasswordResetConfirmFields {
  newPassword: string;
  confirmPassword: string;
}

export interface PasswordResetConfirmFieldErrors {
  newPassword: MessageKey | null;
  confirmPassword: MessageKey | null;
}

export function validatePasswordResetConfirm(
  fields: PasswordResetConfirmFields,
): PasswordResetConfirmFieldErrors {
  const newPasswordError = validatePassword(fields.newPassword);
  const confirmPasswordError = fields.confirmPassword
    ? validatePassword(fields.confirmPassword)
    : "auth.passwordReset.errors.confirmRequired";

  return {
    newPassword: newPasswordError,
    confirmPassword:
      confirmPasswordError ??
      (fields.confirmPassword !== fields.newPassword
        ? "auth.passwordReset.errors.confirmMismatch"
        : null),
  };
}

export { validateEmail };
