import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";

import { usePersonalStore } from "../local-data/PersonalStoreProvider";
import { recordableReminderData } from "./reminder-scheduler";

export function useNotificationInboxSync(enabled: boolean): void {
  const store = usePersonalStore();

  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;

    let active = true;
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
      void store.recordTaskReminder(reminder).catch(() => undefined);
    };

    const receivedSubscription = Notifications.addNotificationReceivedListener(recordNotification);
    const responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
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
  }, [enabled, store]);
}
