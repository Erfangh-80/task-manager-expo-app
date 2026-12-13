import {
  validatePasswordChange,
  type PasswordChangeFields,
} from "../../src/features/auth/password-change-validation";

describe("password change validation", () => {
  it("requires each password field", () => {
    expect(
      validatePasswordChange({ currentPassword: "", newPassword: "", confirmPassword: "" }),
    ).toEqual({
      currentPassword: "auth.errors.passwordRequired",
      newPassword: "auth.errors.passwordRequired",
      confirmPassword: "auth.passwordChange.errors.confirmRequired",
    });
  });

  it("counts Unicode code points and enforces 12 through 128 without trimming", () => {
    const fields: PasswordChangeFields = {
      currentPassword: "😀".repeat(11),
      newPassword: "😀".repeat(129),
      confirmPassword: "😀".repeat(129),
    };

    expect(validatePasswordChange(fields)).toEqual({
      currentPassword: "auth.errors.passwordLength",
      newPassword: "auth.errors.passwordLength",
      confirmPassword: "auth.errors.passwordLength",
    });
    expect(
      validatePasswordChange({
        currentPassword: "  1234567890 ",
        newPassword: "  abcdefghijk ",
        confirmPassword: "  abcdefghijk ",
      }),
    ).toEqual({ currentPassword: null, newPassword: null, confirmPassword: null });
  });

  it("rejects an unchanged password and mismatched confirmation", () => {
    expect(
      validatePasswordChange({
        currentPassword: "same-password-123",
        newPassword: "same-password-123",
        confirmPassword: "different-password-123",
      }),
    ).toEqual({
      currentPassword: null,
      newPassword: "auth.passwordChange.errors.sameAsCurrent",
      confirmPassword: "auth.passwordChange.errors.confirmMismatch",
    });
  });

  it("accepts valid distinct passwords with an exact confirmation", () => {
    expect(
      validatePasswordChange({
        currentPassword: " current-value ",
        newPassword: " replacement value ",
        confirmPassword: " replacement value ",
      }),
    ).toEqual({ currentPassword: null, newPassword: null, confirmPassword: null });
  });
});
