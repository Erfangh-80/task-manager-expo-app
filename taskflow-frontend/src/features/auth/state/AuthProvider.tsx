import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from "react";
import type { PropsWithChildren } from "react";

import type { MessageKey } from "../../../i18n";
import { ApiError, apiRequest } from "../../../lib/api-client";
import { authApi } from "../api/auth-api";
import { tokenStorage } from "../storage/token-storage";
import type {
  CurrentUserResponse,
  LoginInput,
  RegisterInput,
} from "../types";
import {
  authReducer,
  initialAuthState,
  type AuthState,
} from "./auth-reducer";

interface AuthContextValue {
  state: AuthState;
  login(input: LoginInput): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  logout(): Promise<void>;
  clearLocalSession(): Promise<void>;
  refreshAccessToken(): Promise<string | null>;
  requestWithAuth<T>(path: string, init?: RequestInit): Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const accessTokenRef = useRef<string | null>(null);
  const epochRef = useRef(0);
  const refreshPromiseRef = useRef<Promise<string | null> | null>(null);

  const clearLocal = useCallback(async (notice?: MessageKey) => {
    epochRef.current += 1;
    refreshPromiseRef.current = null;
    accessTokenRef.current = null;
    dispatch({ type: "SIGNED_OUT", notice });
    await tokenStorage.clear().catch(() => undefined);
  }, []);

  const performRefresh = useCallback(async (): Promise<string | null> => {
    const epoch = epochRef.current;
    const stored = await tokenStorage.getRefreshToken();

    if (!stored) {
      if (epoch === epochRef.current) {
        await clearLocal();
      }
      return null;
    }

    try {
      const result = await authApi.refresh(stored);

      if (epoch !== epochRef.current) {
        return null;
      }

      try {
        await tokenStorage.setRefreshToken(result.refreshToken);
      } catch {
        if (epoch === epochRef.current) {
          await clearLocal("auth.errors.sessionExpired");
        }
        return null;
      }

      // A logout or a new login may have happened while the token was written.
      if (epoch !== epochRef.current) {
        const latest = await tokenStorage.getRefreshToken();
        if (latest === result.refreshToken) {
          await tokenStorage.clear().catch(() => undefined);
        }
        return null;
      }

      accessTokenRef.current = result.accessToken;
      dispatch({ type: "TOKENS_REFRESHED", accessToken: result.accessToken });
      return result.accessToken;
    } catch {
      if (epoch === epochRef.current) {
        await clearLocal("auth.errors.sessionExpired");
      }
      return null;
    }
  }, [clearLocal]);

  const refreshAccessToken = useCallback((): Promise<string | null> => {
    if (refreshPromiseRef.current) {
      return refreshPromiseRef.current;
    }

    const promise = performRefresh();
    refreshPromiseRef.current = promise;
    void promise.finally(() => {
      if (refreshPromiseRef.current === promise) {
        refreshPromiseRef.current = null;
      }
    });

    return promise;
  }, [performRefresh]);

  const login = useCallback(async (input: LoginInput) => {
    epochRef.current += 1;
    refreshPromiseRef.current = null;

    const result = await authApi.login(input);

    try {
      await tokenStorage.setRefreshToken(result.refreshToken);
    } catch (error) {
      // A session that cannot be restored is not useful: revoke it best-effort
      // and surface a generic failure instead of marking the user authenticated.
      await authApi.logout(result.accessToken).catch(() => undefined);
      throw error;
    }

    accessTokenRef.current = result.accessToken;
    dispatch({
      type: "SIGNED_IN",
      accessToken: result.accessToken,
      user: result.user,
      session: result.session,
    });
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    await authApi.register(input);
  }, []);

  const logout = useCallback(async () => {
    const token = accessTokenRef.current;

    // Invalidate any in-flight refresh before waiting on the network so the
    // session cannot be resurrected while logout is in progress.
    epochRef.current += 1;
    refreshPromiseRef.current = null;

    try {
      if (token) {
        await authApi.logout(token).catch(() => undefined);
      }
    } finally {
      await clearLocal();
    }
  }, [clearLocal]);

  const clearLocalSession = useCallback(() => clearLocal(), [clearLocal]);

  const requestWithAuth = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      let token = accessTokenRef.current;

      if (!token) {
        token = await refreshAccessToken();
      }

      if (!token) {
        throw new ApiError(401, "UNAUTHORIZED", "Unauthorized");
      }

      try {
        return await apiRequest<T>(path, { ...init, accessToken: token });
      } catch (error) {
        const isUnauthorized =
          error instanceof ApiError &&
          error.status === 401 &&
          error.code === "UNAUTHORIZED";

        if (!isUnauthorized) {
          throw error;
        }
      }

      const refreshed = await refreshAccessToken();

      if (!refreshed) {
        throw new ApiError(401, "UNAUTHORIZED", "Unauthorized");
      }

      try {
        return await apiRequest<T>(path, { ...init, accessToken: refreshed });
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          error.code === "UNAUTHORIZED"
        ) {
          await clearLocal("auth.errors.sessionExpired");
        }

        throw error;
      }
    },
    [clearLocal, refreshAccessToken],
  );

  useEffect(() => {
    let active = true;

    async function restore(): Promise<void> {
      const restoreEpoch = epochRef.current;
      const stored = await tokenStorage.getRefreshToken();

      if (!active || restoreEpoch !== epochRef.current) {
        return;
      }

      if (!stored) {
        dispatch({ type: "SIGNED_OUT" });
        return;
      }

      const accessToken = await refreshAccessToken();

      if (!active || restoreEpoch !== epochRef.current || !accessToken) {
        return;
      }

      try {
        const response = await requestWithAuth<CurrentUserResponse>(
          "/api/v1/auth/me",
        );

        if (
          active &&
          restoreEpoch === epochRef.current &&
          response.user
        ) {
          dispatch({ type: "USER_RESTORED", user: response.user });
        }
      } catch {
        // Keep a valid session if profile loading has a transient network error.
        // The next cold start will retry the same authenticated profile request.
      }
    }

    void restore();

    return () => {
      active = false;
    };
  }, [refreshAccessToken, requestWithAuth]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      login,
      register,
      logout,
      clearLocalSession,
      refreshAccessToken,
      requestWithAuth,
    }),
    [state, login, register, logout, clearLocalSession, refreshAccessToken, requestWithAuth],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }

  return context;
}
