export interface UserDto {
  id: string;
  email: string;
  displayName: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDeviceDto {
  deviceId: string | null;
  label: string | null;
  platform: "ios" | "android" | "unknown" | null;
  appVersion: string | null;
}

export interface SessionDto {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  device: SessionDeviceDto;
}

export type SessionStatusFilter = "active" | "revoked" | "all";
export type SessionDisplayStatus = "active" | "revoked" | "expired";
export type SessionRevokedReason =
  | "LOGOUT"
  | "REVOKE"
  | "REVOKE_ALL"
  | "PASSWORD_CHANGE"
  | "PASSWORD_RESET"
  | "REUSE_DETECTED"
  | "ADMIN"
  | "EXPIRED";

export interface ManagedSessionDto {
  id: string;
  isCurrent: boolean;
  status: SessionDisplayStatus;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revokedReason: SessionRevokedReason | null;
  device: SessionDeviceDto;
}

export interface SessionListQuery {
  status: SessionStatusFilter;
  limit: number;
  cursor?: string;
}

export interface SessionListResponse {
  items: ManagedSessionDto[];
  nextCursor: string | null;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  timezone?: string;
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
}

export interface PasswordResetRequestInput {
  email: string;
}

export interface PasswordResetRequestResponse {
  message: string;
}

export interface PasswordResetConfirmInput {
  token: string;
  newPassword: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  session: SessionDto;
  user: UserDto;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

export interface CurrentUserResponse {
  user: UserDto;
}

export interface RegisterResponse {
  user: UserDto;
}
