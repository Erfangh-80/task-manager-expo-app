import { ApiError, apiRequest } from "../src/lib/api-client";

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

describe("apiRequest", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("joins the API base URL with the requested path", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ status: "ok" }));

    await expect(apiRequest<{ status: string }>("/health")).resolves.toEqual({
      status: "ok",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/health",
      expect.objectContaining({ headers: expect.anything() }),
    );
  });

  it("adds a bearer token only when supplied", async () => {
    const fetchMock = jest
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(jsonResponse({ ok: true }));

    await apiRequest("/protected", { accessToken: "token-value" });

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Authorization")).toBe("Bearer token-value");
  });

  it("returns undefined for 204 responses", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => {
        throw new Error("no body");
      },
    } as unknown as Response);

    await expect(apiRequest("/api/v1/auth/logout")).resolves.toBeUndefined();
  });

  it("parses the approved error envelope into ApiError", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password",
            details: { issues: [] },
          },
        },
        401,
      ),
    );

    await expect(apiRequest("/api/v1/auth/login")).rejects.toMatchObject({
      status: 401,
      code: "INVALID_CREDENTIALS",
      message: "Invalid email or password",
      details: { issues: [] },
    });
  });

  it("treats a non-envelope error body as UNKNOWN_ERROR", async () => {
    jest.spyOn(globalThis, "fetch").mockResolvedValue(
      jsonResponse({ message: "proxy error" }, 502),
    );

    await expect(apiRequest("/health")).rejects.toBeInstanceOf(ApiError);
    await expect(apiRequest("/health")).rejects.toMatchObject({
      status: 502,
      code: "UNKNOWN_ERROR",
    });
  });
});
