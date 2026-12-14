import type {
  NotificationInboxItem,
  NotificationInboxResponse,
  NotificationPreferences,
} from "../types";

export type AuthenticatedNotificationsRequest = <T>(
  path: string,
  init?: RequestInit,
) => Promise<T>;

export function createNotificationsApi(request: AuthenticatedNotificationsRequest) {
  return {
    getPreferences(signal?: AbortSignal): Promise<NotificationPreferences> {
      return request<NotificationPreferences>(
        "/api/v1/notifications/preferences",
        signal ? { signal } : {},
      );
    },

    updatePreferences(
      input: Partial<NotificationPreferences>,
    ): Promise<NotificationPreferences> {
      return request<NotificationPreferences>(
        "/api/v1/notifications/preferences",
        { method: "PATCH", body: JSON.stringify(input) },
      );
    },

    listInbox(options: { unreadOnly?: boolean; limit?: number } = {}, signal?: AbortSignal): Promise<NotificationInboxResponse> {
      const search = new URLSearchParams();
      if (options.unreadOnly) search.set("unreadOnly", "true");
      if (options.limit !== undefined) search.set("limit", String(options.limit));
      const suffix = search.size > 0 ? `?${search.toString()}` : "";

      return request<NotificationInboxResponse>(
        `/api/v1/notifications/inbox${suffix}`,
        signal ? { signal } : {},
      );
    },

    recordTaskReminder(input: { taskId: string; dueDate: string }): Promise<NotificationInboxItem> {
      return request<NotificationInboxItem>(
        "/api/v1/notifications/inbox/task-reminders",
        { method: "POST", body: JSON.stringify(input) },
      );
    },

    markRead(id: string): Promise<NotificationInboxItem> {
      return request<NotificationInboxItem>(
        `/api/v1/notifications/inbox/${encodeURIComponent(id)}/read`,
        { method: "PATCH" },
      );
    },
  };
}
