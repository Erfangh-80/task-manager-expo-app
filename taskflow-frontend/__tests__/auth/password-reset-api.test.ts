import { authApi } from "../../src/features/auth/api/auth-api";

afterEach(() => {
  jest.restoreAllMocks();
});

describe("authApi password recovery", () => {
  it("sends a public reset request with only the email", async () => {
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 202,
      json: async () => ({
        message: "If an account exists for that email address, a reset link will be sent.",
      }),
    } as unknown as Response);

    await expect(
      authApi.requestPasswordReset({ email: "user@example.com" }),
    ).resolves.toEqual({
      message: "If an account exists for that email address, a reset link will be sent.",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:3000/api/v1/auth/password/reset/request",
    );
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ email: "user@example.com" });
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
  });

  it("confirms with the deep-link token and preserves the empty 204 response", async () => {
    const json = jest.fn();
    const fetchMock = jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 204,
      json,
    } as unknown as Response);

    await expect(
      authApi.confirmPasswordReset({
        token: "one-time-token",
        newPassword: "  replacement password  ",
      }),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "http://localhost:3000/api/v1/auth/password/reset/confirm",
    );
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      token: "one-time-token",
      newPassword: "  replacement password  ",
    });
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    expect(json).not.toHaveBeenCalled();
  });
});
