import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { usePersonalStore } from "../../local-data/PersonalStoreProvider";
import { createLocalCategoriesApi } from "../../local-data/local-apis";
import { PersonalStoreError } from "../../../lib/personal-store-error";
import type { Category } from "../types";

export type CategoryStatus = "loading" | "success" | "error";

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function useCategory(id: string | undefined) {
  const store = usePersonalStore();
  const api = useMemo(() => createLocalCategoriesApi(store), [store]);

  const [category, setCategory] = useState<Category | null>(null);
  const [status, setStatus] = useState<CategoryStatus>(
    id ? "loading" : "error",
  );
  const [error, setError] = useState<unknown>(
    id ? null : new PersonalStoreError(400, "VALIDATION_ERROR", "Missing category id"),
  );

  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const startRequest = useCallback(async (): Promise<void> => {
    if (!id) {
      return;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    try {
      const result = await api.get(id, controller.signal);

      if (requestId !== requestIdRef.current) {
        return;
      }

      setCategory(result);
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
  }, [api, id]);

  const reload = useCallback(async (): Promise<void> => {
    if (!id) {
      setStatus("error");
      setError(new PersonalStoreError(400, "VALIDATION_ERROR", "Missing category id"));
      return;
    }

    setStatus("loading");
    setError(null);
    await startRequest();
  }, [id, startRequest]);

  useEffect(() => {
    // Fetching the category is an external synchronization; state is only
    // updated after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void startRequest();

    return () => {
      controllerRef.current?.abort();
    };
  }, [startRequest]);

  return { category, status, error, reload };
}
