import { translate } from "../src/i18n";
import {
  validateDisplayName,
  validateEmail,
  validatePassword,
} from "../src/features/auth/validation";

describe("i18n", () => {
  it("defaults to Persian copy and supports English", () => {
    expect(translate("fa", "auth.login.title")).toBe("ورود");
    expect(translate("en", "auth.login.title")).toBe("Sign in");
  });

  it("interpolates parameters", () => {
    expect(translate("en", "auth.home.signedInAs", { name: "Sara" })).toBe(
      "Signed in as Sara",
    );
  });
});

describe("auth validation", () => {
  it("requires and validates email", () => {
    expect(validateEmail("")).toBe("auth.errors.emailRequired");
    expect(validateEmail("not-an-email")).toBe("auth.errors.emailInvalid");
    expect(validateEmail("user@example.com")).toBeNull();
  });

  it("enforces the 12–128 code point password rule", () => {
    expect(validatePassword("")).toBe("auth.errors.passwordRequired");
    expect(validatePassword("short")).toBe("auth.errors.passwordLength");
    expect(validatePassword("😀".repeat(12))).toBeNull();
    expect(validatePassword("a".repeat(129))).toBe("auth.errors.passwordLength");
  });

  it("requires a non-blank display name", () => {
    expect(validateDisplayName("   ")).toBe("auth.errors.displayNameRequired");
    expect(validateDisplayName("User")).toBeNull();
  });
});
