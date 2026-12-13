import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { ApiError, apiRequest } from "../../src/lib/api-client";
import { authApi } from "../../src/features/auth/api/auth-api";
import { AuthProvider, useAuth } from "../../src/features/auth/state/AuthProvider";
import { tokenStorage } from "../../src/features/auth/storage/token-storage";

jest.mock("../../src/lib/api-client", () => ({
  ...jest.requireActual("../../src/lib/api-client"),
  apiRequest: jest.fn(),
}));

jest.mock("../../src/features/auth/api/auth-api", () => ({
  authApi: {
    login: jest.fn(),
    register: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  },
}));

const refreshMock = authApi.refresh as jest.Mock;
const logoutMock = authApi.logout as jest.Mock;
const apiRequestMock = apiRequest as jest.Mock;

const restoredUser = {
  id: "user-1",
  email: "noor@example.com",
  displayName: "Noor Example",
  timezone: "Europe/Amsterdam",
  isActive: true,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

function wrapper({ children }: PropsWithChildren) {
  return <AuthProvider>{children}</AuthProvider>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(async () => {
  refreshMock.mockReset();
  logoutMock.mockReset();
  apiRequestMock.mockReset();
  refreshMock.mockResolvedValue({ accessToken: "access-1", refreshToken: "refresh-1" });
  logoutMock.mockResolvedValue(undefined);
  apiRequestMock.mockResolvedValue({ user: restoredUser });
  await tokenStorage.clear();
});

describe("AuthProvider", () => {
  it("is unauthenticated when no refresh token is stored", async () => {
    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.state.status).toBe("unauthenticated"));
    expect(refreshMock).not.toHaveBeenCalled();
  });

  it("restores a session from a stored refresh token", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() =>
      expect(result.current.state.user?.displayName).toBe("Noor Example"),
    );
    expect(result.current.state.status).toBe("authenticated");
    expect(refreshMock).toHaveBeenCalledWith("stored-token");
    expect(result.current.state.accessToken).toBe("access-1");
    expect(apiRequestMock).toHaveBeenCalledWith("/api/v1/auth/me", {
      accessToken: "access-1",
    });
    await expect(tokenStorage.getRefreshToken()).resolves.toBe("refresh-1");
  });

  it("clears local state when restoration fails", async () => {
    await tokenStorage.setRefreshToken("stored-token");
    refreshMock.mockRejectedValue(
      new ApiError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token"),
    );

    const { result } = await renderHook(() => useAuth(), { wrapper });

    await waitFor(() => expect(result.current.state.status).toBe("unauthenticated"));
    expect(result.current.state.notice).toBe("auth.errors.sessionExpired");
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
  });

  it("performs only one refresh for concurrent callers", async () => {
    await tokenStorage.setRefreshToken("stored-token");
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() =>
      expect(result.current.state.user?.displayName).toBe("Noor Example"),
    );

    refreshMock.mockClear();
    const pending = deferred<{ accessToken: string; refreshToken: string }>();
    refreshMock.mockReturnValue(pending.promise);

    let first!: Promise<string | null>;
    let second!: Promise<string | null>;

    await act(async () => {
      first = result.current.refreshAccessToken();
      second = result.current.refreshAccessToken();
    });

    await waitFor(() => expect(refreshMock).toHaveBeenCalledTimes(1));

    await act(async () => {
      pending.resolve({ accessToken: "access-2", refreshToken: "refresh-2" });
      await Promise.all([first!, second!]);
    });

    expect(result.current.state.accessToken).toBe("access-2");
  });

  it("refreshes and retries a protected request exactly once", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() =>
      expect(result.current.state.user?.displayName).toBe("Noor Example"),
    );

    refreshMock.mockClear();
    refreshMock.mockResolvedValue({ accessToken: "access-2", refreshToken: "refresh-2" });
    apiRequestMock.mockClear();
    apiRequestMock
      .mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "Unauthorized"))
      .mockResolvedValueOnce({ ok: true });

    let response: { ok: boolean } | undefined;
    await act(async () => {
      response = await result.current.requestWithAuth<{ ok: boolean }>("/protected");
    });

    expect(response).toEqual({ ok: true });
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(apiRequestMock).toHaveBeenCalledTimes(2);
    expect(apiRequestMock.mock.calls[0]?.[1]).toMatchObject({ accessToken: "access-1" });
    expect(apiRequestMock.mock.calls[1]?.[1]).toMatchObject({ accessToken: "access-2" });
  });

  it("clears auth when the retried request is unauthorized again", async () => {
    await tokenStorage.setRefreshToken("stored-token");

    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() =>
      expect(result.current.state.user?.displayName).toBe("Noor Example"),
    );

    refreshMock.mockClear();
    refreshMock.mockResolvedValue({ accessToken: "access-2", refreshToken: "refresh-2" });
    apiRequestMock.mockClear();
    apiRequestMock
      .mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "Unauthorized"))
      .mockRejectedValueOnce(new ApiError(401, "UNAUTHORIZED", "Unauthorized"));

    await act(async () => {
      await expect(result.current.requestWithAuth("/protected")).rejects.toMatchObject({
        code: "UNAUTHORIZED",
      });
    });

    expect(result.current.state.status).toBe("unauthenticated");
    expect(result.current.state.notice).toBe("auth.errors.sessionExpired");
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
  });

  it("does not restore a profile response that completes after logout", async () => {
    await tokenStorage.setRefreshToken("stored-token");
    const pending = deferred<{ user: typeof restoredUser }>();
    apiRequestMock.mockReturnValue(pending.promise);

    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.state.status).toBe("authenticated"));
    await waitFor(() =>
      expect(apiRequestMock).toHaveBeenCalledWith("/api/v1/auth/me", {
        accessToken: "access-1",
      }),
    );

    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.state.user).toBeNull();

    await act(async () => {
      pending.resolve({ user: restoredUser });
      await pending.promise;
    });

    expect(result.current.state.status).toBe("unauthenticated");
    expect(result.current.state.user).toBeNull();
  });

  it("discards a refresh result that completes after logout", async () => {
    await tokenStorage.setRefreshToken("stored-token");
    const { result } = await renderHook(() => useAuth(), { wrapper });
    await waitFor(() =>
      expect(result.current.state.user?.displayName).toBe("Noor Example"),
    );

    refreshMock.mockClear();
    const pending = deferred<{ accessToken: string; refreshToken: string }>();
    refreshMock.mockReturnValue(pending.promise);

    let refreshPromise!: Promise<string | null>;
    await act(async () => {
      refreshPromise = result.current.refreshAccessToken();
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.state.status).toBe("unauthenticated");
    expect(result.current.state.user).toBeNull();

    await act(async () => {
      pending.resolve({ accessToken: "stale-access", refreshToken: "stale-refresh" });
      await refreshPromise!;
    });

    expect(result.current.state.status).toBe("unauthenticated");
    expect(result.current.state.accessToken).toBeNull();
    expect(result.current.state.user).toBeNull();
    await expect(tokenStorage.getRefreshToken()).resolves.toBeNull();
  });
});
