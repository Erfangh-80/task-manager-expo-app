import { pingDatabase } from "../../db/prisma";

export interface HealthStatus {
  status: "ok";
  service: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface DatabaseHealthStatus {
  status: "ok" | "degraded";
  database: "up" | "down";
  timestamp: string;
}

export function getHealthStatus(): HealthStatus {
  return {
    status: "ok",
    service: "taskflow-backend",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  };
}

export async function getDatabaseHealthStatus(): Promise<DatabaseHealthStatus> {
  try {
    await pingDatabase();
    return { status: "ok", database: "up", timestamp: new Date().toISOString() };
  } catch {
    return { status: "degraded", database: "down", timestamp: new Date().toISOString() };
  }
}
