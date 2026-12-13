import type { MessageKey } from "../../../i18n";
import type { SessionDto, UserDto } from "../types";

export type AuthStatus = "restoring" | "unauthenticated" | "authenticated";

export interface AuthState {
  status: AuthStatus;
  accessToken: string | null;
  user: UserDto | null;
  session: SessionDto | null;
  notice: MessageKey | null;
}

export type AuthAction =
  | { type: "RESTORING" }
  | { type: "RESTORED"; accessToken: string }
  | { type: "SIGNED_IN"; accessToken: string; user: UserDto; session: SessionDto }
  | { type: "TOKENS_REFRESHED"; accessToken: string }
  | { type: "USER_RESTORED"; user: UserDto }
  | { type: "SIGNED_OUT"; notice?: MessageKey };

export const initialAuthState: AuthState = {
  status: "restoring",
  accessToken: null,
  user: null,
  session: null,
  notice: null,
};

export function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "RESTORING":
      return { ...initialAuthState };
    case "RESTORED":
      return {
        ...state,
        status: "authenticated",
        accessToken: action.accessToken,
        notice: null,
      };
    case "SIGNED_IN":
      return {
        status: "authenticated",
        accessToken: action.accessToken,
        user: action.user,
        session: action.session,
        notice: null,
      };
    case "TOKENS_REFRESHED":
      return {
        ...state,
        status: "authenticated",
        accessToken: action.accessToken,
        notice: null,
      };
    case "USER_RESTORED":
      return state.status === "authenticated"
        ? { ...state, user: action.user }
        : state;
    case "SIGNED_OUT":
      return {
        ...initialAuthState,
        status: "unauthenticated",
        notice: action.notice ?? null,
      };
    default:
      return state;
  }
}
