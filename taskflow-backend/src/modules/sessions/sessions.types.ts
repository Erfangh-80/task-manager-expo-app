export const SESSION_STATUSES = ["active", "revoked", "all"] as const;
export type SessionStatusFilter = (typeof SESSION_STATUSES)[number];
export type SessionDisplayStatus = "active" | "revoked" | "expired";

export const SESSION_REVOKED_REASONS = [
  "LOGOUT",
  "REVOKE",
  "REVOKE_ALL",
  "PASSWORD_CHANGE",
  "PASSWORD_RESET",
  "REUSE_DETECTED",
  "ADMIN",
  "EXPIRED",
] as const;
export type SessionRevokedReason = (typeof SESSION_REVOKED_REASONS)[number];
export type SessionMutationReason = "LOGOUT" | "REVOKE";

export interface SessionDeviceDto {
  deviceId: string | null;
  label: string | null;
  platform: "ios" | "android" | "unknown" | null;
  appVersion: string | null;
}

export interface SessionDto {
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
  items: SessionDto[];
  nextCursor: string | null;
}

export interface SessionRecord {
  id: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: SessionRevokedReason | null;
  deviceId: string | null;
  deviceLabel: string | null;
  platform: string | null;
  appVersion: string | null;
}

export interface SessionCursor {
  id: string;
  lastSeenAt: string;
}
