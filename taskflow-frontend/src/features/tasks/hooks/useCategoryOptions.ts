import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useAuth } from "../../auth/state/AuthProvider";
import { createCategoriesApi } from "../../categories/api/categories-api";
import type { Category } from "../../categories/types";

export type CategoryOptionsStatus = "loading" | "success" | "error";

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function useCategoryOptions() {
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createCategoriesApi(requestWithAuth),
    [requestWithAuth],
  );

  const [items, setItems] = useState<Category[]>([]);
  const [status, setStatus] = useState<CategoryOptionsStatus>("loading");
  const [error, setError] = useState<unknown>(null);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    setStatus("loading");
    setError(null);

    try {
      const result = await api.list({ limit: 100 }, controller.signal);

      if (requestId !== requestIdRef.current) {
        return;
      }

      setItems(result.items);
      setStatus("success");
    } catch (caught) {
      if (controller.signal.aborted || isAbortError(caught)) {
        return;
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      setError(caught);
      setStatus("error");
    }
  }, [api]);

  useEffect(() => {
    // Option loading is an external synchronization; state updates occur after
    // the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();

    return () => {
      controllerRef.current?.abort();
    };
  }, [load]);

  return { items, status, error, reload: load };
}
