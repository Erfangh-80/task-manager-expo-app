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
      const collected = new Map<string, Category>();
      const seenCursors = new Set<string>();
      let cursor: string | undefined;

      while (true) {
        const result = await api.list(
          { limit: 100, ...(cursor ? { cursor } : {}) },
          controller.signal,
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        for (const category of result.items) {
          collected.set(category.id, category);
        }

        const nextCursor = result.nextCursor;

        if (!nextCursor) {
          break;
        }

        if (seenCursors.has(nextCursor)) {
          throw new Error("Category pagination returned a repeated cursor");
        }

        seenCursors.add(nextCursor);
        cursor = nextCursor;
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      setItems(Array.from(collected.values()));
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
