import { useCallback, useMemo, useRef, useState } from "react";

import { useAuth } from "../../auth/state/AuthProvider";
import { createCategoriesApi } from "../api/categories-api";
import type { Category } from "../types";

export const CATEGORIES_PAGE_SIZE = 50;

export type CategoriesStatus =
  | "idle"
  | "loading"
  | "refreshing"
  | "success"
  | "error";

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function mergeById(existing: Category[], incoming: Category[]): Category[] {
  const seen = new Set(existing.map((category) => category.id));
  const merged = [...existing];

  for (const category of incoming) {
    if (!seen.has(category.id)) {
      seen.add(category.id);
      merged.push(category);
    }
  }

  return merged;
}

export function useCategories() {
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createCategoriesApi(requestWithAuth),
    [requestWithAuth],
  );

  const [items, setItems] = useState<Category[]>([]);
  const [status, setStatus] = useState<CategoriesStatus>("idle");
  const [error, setError] = useState<unknown>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [query, setQueryState] = useState("");
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const itemsRef = useRef<Category[]>([]);
  const statusRef = useRef<CategoriesStatus>("idle");
  const nextCursorRef = useRef<string | null>(null);
  const queryRef = useRef("");
  const isLoadingMoreRef = useRef(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const updateStatus = useCallback((next: CategoriesStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const replaceItems = useCallback((next: Category[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const replaceNextCursor = useCallback((next: string | null) => {
    nextCursorRef.current = next;
    setNextCursor(next);
  }, []);

  const setQuery = useCallback((value: string) => {
    queryRef.current = value;
    setQueryState(value);
  }, []);

  const refresh = useCallback(
    async (nextQuery?: string): Promise<void> => {
      const next = nextQuery ?? queryRef.current;
      const isNewQuery = next !== queryRef.current;

      queryRef.current = next;
      setQueryState(next);

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (isNewQuery) {
        replaceItems([]);
        replaceNextCursor(null);
      }

      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
      setError(null);
      updateStatus(itemsRef.current.length > 0 ? "refreshing" : "loading");

      try {
        const page = await api.list(
          {
            q: next.trim() ? next.trim() : undefined,
            limit: CATEGORIES_PAGE_SIZE,
          },
          controller.signal,
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        replaceItems(page.items);
        replaceNextCursor(page.nextCursor);
        updateStatus("success");
      } catch (caught) {
        if (controller.signal.aborted || isAbortError(caught)) {
          return;
        }

        if (requestId !== requestIdRef.current) {
          return;
        }

        setError(caught);
        updateStatus("error");
      }
    },
    [api, replaceItems, replaceNextCursor, updateStatus],
  );

  const loadMore = useCallback(async (): Promise<void> => {
    const cursor = nextCursorRef.current;

    if (
      !cursor ||
      isLoadingMoreRef.current ||
      statusRef.current === "loading" ||
      statusRef.current === "refreshing"
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    const queryAtRequest = queryRef.current;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);

    try {
      const page = await api.list({
        q: queryAtRequest.trim() ? queryAtRequest.trim() : undefined,
        limit: CATEGORIES_PAGE_SIZE,
        cursor,
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      replaceItems(mergeById(itemsRef.current, page.items));
      replaceNextCursor(page.nextCursor);
      setError(null);
      updateStatus("success");
    } catch (caught) {
      if (isAbortError(caught) || requestId !== requestIdRef.current) {
        return;
      }

      setError(caught);
    } finally {
      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
    }
  }, [api, replaceItems, replaceNextCursor, updateStatus]);

  const removeLocal = useCallback(
    (id: string) => {
      replaceItems(itemsRef.current.filter((category) => category.id !== id));
    },
    [replaceItems],
  );

  return {
    items,
    status,
    error,
    nextCursor,
    query,
    isLoadingMore,
    refresh,
    loadMore,
    setQuery,
    removeLocal,
  };
}
