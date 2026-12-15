import * as Notifications from "expo-notifications";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";

import { PersonalStoreProvider } from "../../src/features/local-data/PersonalStoreProvider";
import type { PersonalStore } from "../../src/features/local-data/personal-store";
import { useNotificationInboxSync } from "../../src/features/notifications/useNotificationInboxSync";

jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  addNotificationReceivedListener: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
}));

type NotificationListener = (notification: Notifications.Notification) => void;
type ResponseListener = (response: Notifications.NotificationResponse) => void;

let receivedListener: NotificationListener | undefined;
let responseListener: ResponseListener | undefined;
const removeReceived = jest.fn();
const removeResponse = jest.fn();
const recordTaskReminder = jest.fn<Promise<null>, [{ taskId: string; dueDate: string }]>().mockResolvedValue(null);
const store = { recordTaskReminder } as unknown as PersonalStore;

function notification(data: Record<string, unknown>): Notifications.Notification {
  return {
    request: { content: { data } },
  } as Notifications.Notification;
}

function wrapper({ children }: PropsWithChildren) {
  return <PersonalStoreProvider store={store}>{children}</PersonalStoreProvider>;
}

beforeEach(() => {
  receivedListener = undefined;
  responseListener = undefined;
  recordTaskReminder.mockClear();
  jest.clearAllMocks();

  jest.mocked(Notifications.addNotificationReceivedListener).mockImplementation((listener) => {
    receivedListener = listener;
    return { remove: removeReceived } as Notifications.Subscription;
  });
  jest.mocked(Notifications.addNotificationResponseReceivedListener).mockImplementation((listener) => {
    responseListener = listener;
    return { remove: removeResponse } as Notifications.Subscription;
  });
  jest.mocked(Notifications.getLastNotificationResponseAsync).mockResolvedValue(
    null as Awaited<ReturnType<typeof Notifications.getLastNotificationResponseAsync>>,
  );
  removeReceived.mockClear();
  removeResponse.mockClear();
});

describe("local notification inbox listener", () => {
  it("records valid reminders from foreground, response, and last response through the injected store", async () => {
    const last = notification({
      notificationType: "TASK_REMINDER",
      taskId: "task-last",
      dueDate: "2026-12-21",
    });
    jest.mocked(Notifications.getLastNotificationResponseAsync).mockResolvedValue({
      notification: last,
    } as Notifications.NotificationResponse);

    const { unmount } = await renderHook(() => useNotificationInboxSync(true), { wrapper });

    await waitFor(() => expect(recordTaskReminder).toHaveBeenCalledTimes(1));
    expect(recordTaskReminder).toHaveBeenCalledWith({ taskId: "task-last", dueDate: "2026-12-21" });

    await act(async () => {
      receivedListener?.(
        notification({
          notificationType: "TASK_REMINDER",
          taskId: "task-received",
          dueDate: "2026-12-22",
        }),
      );
      responseListener?.({
        notification: notification({
          notificationType: "TASK_REMINDER",
          taskId: "task-response",
          dueDate: "2026-12-23",
        }),
      } as Notifications.NotificationResponse);
      receivedListener?.(notification({ notificationType: "OTHER", taskId: "ignored", dueDate: "2026-12-24" }));
      receivedListener?.(notification({ notificationType: "TASK_REMINDER", taskId: "invalid", dueDate: "2026-02-30" }));
    });

    await waitFor(() => expect(recordTaskReminder).toHaveBeenCalledTimes(3));
    expect(recordTaskReminder.mock.calls.map(([input]) => input)).toEqual([
      { taskId: "task-last", dueDate: "2026-12-21" },
      { taskId: "task-received", dueDate: "2026-12-22" },
      { taskId: "task-response", dueDate: "2026-12-23" },
    ]);

    await act(async () => { unmount(); });
    expect(removeReceived).toHaveBeenCalledTimes(1);
    expect(removeResponse).toHaveBeenCalledTimes(1);
  });

  it("does not attach listeners while local notification syncing is disabled", () => {
    renderHook(() => useNotificationInboxSync(false), { wrapper });

    expect(Notifications.setNotificationHandler).not.toHaveBeenCalled();
    expect(Notifications.addNotificationReceivedListener).not.toHaveBeenCalled();
    expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
    expect(Notifications.getLastNotificationResponseAsync).not.toHaveBeenCalled();
  });
});
