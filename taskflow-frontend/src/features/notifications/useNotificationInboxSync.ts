import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";

import type { AuthenticatedNotificationsRequest } from "./api/notifications-api";
import { createNotificationsApi } from "./api/notifications-api";
import { recordableReminderData } from "./reminder-scheduler";

export function useNotificationInboxSync(
  requestWithAuth: AuthenticatedNotificationsRequest,
  enabled: boolean,
): void {
  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;

    let active = true;
    const api = createNotificationsApi(requestWithAuth);
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });

    const recordNotification = (notification: Notifications.Notification) => {
      const reminder = recordableReminderData(notification.request.content.data);
      if (!reminder) return;

      void api.recordTaskReminder(reminder).catch(() => undefined);
    };

    const receivedSubscription =
      Notifications.addNotificationReceivedListener(recordNotification);
    const responseSubscription =
      Notifications.addNotificationResponseReceivedListener((response) => {
        recordNotification(response.notification);
      });

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (active && response) recordNotification(response.notification);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  }, [enabled, requestWithAuth]);
}
