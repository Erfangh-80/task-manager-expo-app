import { useCallback, useMemo, useRef, useState } from "react";

import { useAuth } from "../../auth/state/AuthProvider";
import { createNotificationsApi } from "../../notifications/api/notifications-api";
import { syncTaskReminder } from "../../notifications/reminder-scheduler";
import { createTasksApi } from "../api/tasks-api";
import type { Task } from "../types";

export const TRASH_PAGE_SIZE = 20;

export type TrashStatus = "idle" | "loading" | "refreshing" | "success" | "error";

function isAbortError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function useTrashTasks() {
  const { requestWithAuth } = useAuth();
  const api = useMemo(
    () => createTasksApi(requestWithAuth),
    [requestWithAuth],
  );
  const notificationsApi = useMemo(
    () => createNotificationsApi(requestWithAuth),
    [requestWithAuth],
  );

  const [items, setItems] = useState<Task[]>([]);
  const [status, setStatus] = useState<TrashStatus>("idle");
  const [error, setError] = useState<unknown>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<unknown>(null);

  const itemsRef = useRef<Task[]>([]);
  const statusRef = useRef<TrashStatus>("idle");
  const pageRef = useRef(1);
  const totalRef = useRef(0);
  const isLoadingMoreRef = useRef(false);
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const updateStatus = useCallback((next: TrashStatus) => {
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

  const refresh = useCallback(async (): Promise<void> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;

    isLoadingMoreRef.current = false;
    setIsLoadingMore(false);
    setRestoreError(null);
    setError(null);
    updateStatus(itemsRef.current.length > 0 ? "refreshing" : "loading");

    try {
      const result = await api.listTrash(1, TRASH_PAGE_SIZE, controller.signal);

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
  }, [api, replaceItems, replacePage, replaceTotal, updateStatus]);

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
      const result = await api.listTrash(nextPage, TRASH_PAGE_SIZE);

      if (requestId !== requestIdRef.current) {
        return;
      }

      const seen = new Set(itemsRef.current.map((task) => task.id));
      replaceItems([
        ...itemsRef.current,
        ...result.items.filter((task) => !seen.has(task.id)),
      ]);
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

  const restore = useCallback(
    async (id: string): Promise<boolean> => {
      if (restoringId) {
        return false;
      }

      setRestoringId(id);
      setRestoreError(null);

      try {
        const restoredTask = await api.restore(id);
        try {
          const preferences = await notificationsApi.getPreferences();
          if (preferences) {
            await syncTaskReminder(restoredTask, preferences);
          }
        } catch {
          // Restoring remains successful if native reminders cannot be updated.
        }
        replaceItems(itemsRef.current.filter((task) => task.id !== id));
        replaceTotal(Math.max(0, totalRef.current - 1));
        return true;
      } catch (caught) {
        setRestoreError(caught);
        return false;
      } finally {
        setRestoringId(null);
      }
    },
    [api, notificationsApi, replaceItems, replaceTotal, restoringId],
  );

  return {
    items,
    status,
    error,
    page,
    total,
    isLoadingMore,
    restoringId,
    restoreError,
    refresh,
    loadMore,
    restore,
  };
}
