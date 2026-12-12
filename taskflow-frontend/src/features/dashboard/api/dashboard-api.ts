import type { DashboardSummary } from "../types";

export type AuthenticatedRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export function createDashboardApi(request: AuthenticatedRequest) {
  return {
    getSummary(signal?: AbortSignal): Promise<DashboardSummary> {
      return request<DashboardSummary>(
        "/api/v1/dashboard/summary",
        signal ? { signal } : {},
      );
    },
  };
}
