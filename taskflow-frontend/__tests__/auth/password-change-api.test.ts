import { authApi } from "../../src/features/auth/api/auth-api";
import type { PasswordChangeInput } from "../../src/features/auth/types";

describe("authApi.changePassword", () => {
  it("uses the authenticated request pipeline and sends only current and new password", async () => {
    const request = jest.fn<Promise<void>, [string, RequestInit?]>().mockResolvedValue(undefined);
    const authenticatedRequest = request as unknown as <T>(
      path: string,
      init?: RequestInit,
    ) => Promise<T>;
    const input: PasswordChangeInput = {
      currentPassword: "current password",
      newPassword: "replacement password",
    };

    await authApi.changePassword(input, authenticatedRequest);

    expect(request).toHaveBeenCalledWith("/api/v1/auth/password/change", {
      method: "POST",
      body: JSON.stringify(input),
    });
    expect(request.mock.calls[0]?.[1]?.body).not.toContain("confirmPassword");
  });
});
