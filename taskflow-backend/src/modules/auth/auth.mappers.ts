import type { User, UserSession } from "../../generated/prisma/client";
import type { SessionDto, UserDto } from "./auth.types";

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    timezone: user.timezone,
    isActive: user.isActive,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function normalizePlatform(value: string | null): SessionDto["device"]["platform"] {
  if (value === "ios" || value === "android" || value === "unknown") {
    return value;
  }

  return null;
}

export function toSessionDto(session: UserSession): SessionDto {
  return {
    id: session.id,
    createdAt: session.createdAt.toISOString(),
    lastSeenAt: session.lastSeenAt.toISOString(),
    expiresAt: session.expiresAt.toISOString(),
    device: {
      deviceId: session.deviceId,
      label: session.deviceLabel,
      platform: normalizePlatform(session.platform),
      appVersion: session.appVersion,
    },
  };
}
