import { useCallback, useMemo, useRef, useState } from "react";

import { useAuth } from "../../auth/state/AuthProvider";
import { createTasksApi } from "../api/tasks-api";
import type { Task, TaskFilters, TaskPriority, TaskSort, TaskStatus } from "../types";
import { parseJalaliDateInput } from "../jalali";

export const TASKS_PAGE_SIZE = 20;

export type TasksStatus = "idle" | "loading" | "refreshing" | "success" | "error";

export interface TaskFilterState {
  query: string;
  status: TaskStatus | null;
  priority: TaskPriority | null;
  categoryId: string | null;
  dueDate: string;
  dueFrom: string;
  dueTo: string;
  today: boolean;
  overdue: boolean;
  sort: TaskSort;
}

export const EMPTY_TASK_FILTERS: TaskFilterState = {
  query: "",
  status: null,
  priority: null,
  categoryId: null,
  dueDate: "",
  dueFrom: "",
  dueTo: "",
  today: false,
  overdue: false,
  sort: "default",
};

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

function mergeById(existing: Task[], incoming: Task[]): Task[] {
  const seen = new Set(existing.map((task) => task.id));
  const merged = [...existing];

  for (const task of incoming) {
    if (!seen.has(task.id)) {
      seen.add(task.id);
      merged.push(task);
    }
  }

  return merged;
}

function parseDateFilter(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? parseJalaliDateInput(trimmed) ?? undefined : undefined;
}

function toApiFilters(filters: TaskFilterState): TaskFilters {
  return {
    q: filters.query.trim() ? filters.query.trim() : undefined,
    status: filters.status ?? undefined,
    priority: filters.priority ?? undefined,
    categoryId: filters.categoryId ?? undefined,
    dueDate: parseDateFilter(filters.dueDate),
    dueFrom: parseDateFilter(filters.dueFrom),
    dueTo: parseDateFilter(filters.dueTo),
    today: filters.today || undefined,
    overdue: filters.overdue || undefined,
    sort: filters.sort,
  };
}

export function useTasks() {
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createTasksApi(requestWithAuth),
    [requestWithAuth],
  );

  const [items, setItems] = useState<Task[]>([]);
  const [status, setStatus] = useState<TasksStatus>("idle");
  const [error, setError] = useState<unknown>(null);
  const [filters, setFiltersState] = useState<TaskFilterState>(
    EMPTY_TASK_FILTERS,
  );
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const itemsRef = useRef<Task[]>([]);
  const statusRef = useRef<TasksStatus>("idle");
  const filtersRef = useRef<TaskFilterState>(EMPTY_TASK_FILTERS);
  const pageRef = useRef(1);
  const totalRef = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const updateStatus = useCallback((next: TasksStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const replaceItems = useCallback((next: Task[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const replacePage = useCallback((next: number) => {
    pageRef.current = next;
    setPage(next);
  }, []);

  const replaceTotal = useCallback((next: number) => {
    totalRef.current = next;
    setTotal(next);
  }, []);

  const replaceFilters = useCallback((next: TaskFilterState) => {
    filtersRef.current = next;
    setFiltersState(next);
  }, []);

  const refresh = useCallback(
    async (patch?: Partial<TaskFilterState>): Promise<void> => {
      const nextFilters = patch
        ? { ...filtersRef.current, ...patch }
        : filtersRef.current;
      const isNewQuery =
        patch?.query !== undefined &&
        patch.query !== filtersRef.current.query;

      replaceFilters(nextFilters);

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;

      if (isNewQuery) {
        replaceItems([]);
        replaceTotal(0);
      }

      isLoadingMoreRef.current = false;
      setIsLoadingMore(false);
      setError(null);
      updateStatus(itemsRef.current.length > 0 ? "refreshing" : "loading");

      try {
        const result = await api.list(
          {
            ...toApiFilters(nextFilters),
            page: 1,
            pageSize: TASKS_PAGE_SIZE,
          },
          controller.signal,
        );

        if (requestId !== requestIdRef.current) {
          return;
        }

        replaceItems(result.items);
        replacePage(result.page);
        replaceTotal(result.total);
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
    [
      api,
      replaceFilters,
      replaceItems,
      replacePage,
      replaceTotal,
      updateStatus,
    ],
  );

  const loadMore = useCallback(async (): Promise<void> => {
    if (
      isLoadingMoreRef.current ||
      statusRef.current === "loading" ||
      statusRef.current === "refreshing" ||
      itemsRef.current.length >= totalRef.current
    ) {
      return;
    }

    const requestId = requestIdRef.current;
    isLoadingMoreRef.current = true;
    setIsLoadingMore(true);
    const nextPage = pageRef.current + 1;

    try {
      const result = await api.list({
        ...toApiFilters(filtersRef.current),
        page: nextPage,
        pageSize: TASKS_PAGE_SIZE,
      });

      if (requestId !== requestIdRef.current) {
        return;
      }

      replaceItems(mergeById(itemsRef.current, result.items));
      replacePage(result.page);
      replaceTotal(result.total);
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
  }, [api, replaceItems, replacePage, replaceTotal, updateStatus]);

  const clearFilters = useCallback(async (): Promise<void> => {
    await refresh(EMPTY_TASK_FILTERS);
  }, [refresh]);

  const removeLocal = useCallback(
    (id: string) => {
      replaceItems(itemsRef.current.filter((task) => task.id !== id));
      replaceTotal(Math.max(0, totalRef.current - 1));
    },
    [replaceItems, replaceTotal],
  );

  return {
    items,
    status,
    error,
    filters,
    page,
    total,
    isLoadingMore,
    refresh,
    loadMore,
    clearFilters,
    removeLocal,
  };
}
