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
