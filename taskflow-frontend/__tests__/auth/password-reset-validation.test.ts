import { validatePasswordResetConfirm } from "../../src/features/auth/password-reset-validation";

describe("password reset confirmation validation", () => {
  it("requires the new password and confirmation", () => {
    expect(
      validatePasswordResetConfirm({ newPassword: "", confirmPassword: "" }),
    ).toEqual({
      newPassword: "auth.errors.passwordRequired",
      confirmPassword: "auth.passwordReset.errors.confirmRequired",
    });
  });

  it("counts Unicode code points and preserves whitespace exactly", () => {
    expect(
      validatePasswordResetConfirm({
        newPassword: "😀".repeat(129),
        confirmPassword: "😀".repeat(129),
      }),
    ).toEqual({
      newPassword: "auth.errors.passwordLength",
      confirmPassword: "auth.errors.passwordLength",
    });

    expect(
      validatePasswordResetConfirm({
        newPassword: "  1234567890 ",
        confirmPassword: "  1234567890 ",
      }),
    ).toEqual({ newPassword: null, confirmPassword: null });
  });

  it("rejects confirmation mismatch without changing either value", () => {
    expect(
      validatePasswordResetConfirm({
        newPassword: "replacement password",
        confirmPassword: "replacement password ",
      }),
    ).toEqual({
      newPassword: null,
      confirmPassword: "auth.passwordReset.errors.confirmMismatch",
    });
  });

  it("accepts an exact valid confirmation", () => {
    expect(
      validatePasswordResetConfirm({
        newPassword: "  replacement password  ",
        confirmPassword: "  replacement password  ",
      }),
    ).toEqual({ newPassword: null, confirmPassword: null });
  });
});
