import { useCallback, useMemo, useRef, useState } from "react";

import { useAuth } from "../../auth/state/AuthProvider";
import { createDashboardApi } from "../api/dashboard-api";
import type { DashboardSummary } from "../types";

export type DashboardStatus = "loading" | "refreshing" | "success" | "error";

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function useDashboardSummary() {
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createDashboardApi(requestWithAuth),
    [requestWithAuth],
  );

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [status, setStatus] = useState<DashboardStatus>("loading");
  const [error, setError] = useState<unknown>(null);
  const summaryRef = useRef<DashboardSummary | null>(null);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setError(null);
    setStatus(summaryRef.current ? "refreshing" : "loading");

    try {
      const result = await api.getSummary(controller.signal);

      if (requestId !== requestIdRef.current) {
        return;
      }

      summaryRef.current = result;
      setSummary(result);
      setStatus("success");
    } catch (caught) {
      if (
        controller.signal.aborted ||
        isAbortError(caught) ||
        requestId !== requestIdRef.current
      ) {
        return;
      }

      setError(caught);
      setStatus("error");
    }
  }, [api]);

  return { summary, status, error, refresh, cancel };
}
