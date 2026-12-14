import * as Notifications from "expo-notifications";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useNotificationInboxSync } from "../../src/features/notifications/useNotificationInboxSync";
import type { AuthenticatedNotificationsRequest } from "../../src/features/notifications/api/notifications-api";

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

function createRequestMock(): jest.MockedFunction<AuthenticatedNotificationsRequest> {
  const mock = jest.fn() as jest.MockedFunction<AuthenticatedNotificationsRequest>;
  mock.mockImplementation(async <T,>() => ({} as T));
  return mock;
}

function notification(data: Record<string, unknown>): Notifications.Notification {
  return {
    request: { content: { data } },
  } as Notifications.Notification;
}

beforeEach(() => {
  receivedListener = undefined;
  responseListener = undefined;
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

describe("authenticated notification listener", () => {
  it("records valid task reminders from the foreground, response, and last response", async () => {
    const requestWithAuth = createRequestMock();
    const last = notification({
      notificationType: "TASK_REMINDER",
      taskId: "task-last",
      dueDate: "2026-12-21",
    });
    jest.mocked(Notifications.getLastNotificationResponseAsync).mockResolvedValue({
      notification: last,
    } as Notifications.NotificationResponse);

    const { unmount } = await renderHook(() =>
      useNotificationInboxSync(requestWithAuth, true),
    );

    await waitFor(() => expect(requestWithAuth).toHaveBeenCalledTimes(1));
    expect(requestWithAuth).toHaveBeenCalledWith(
      "/api/v1/notifications/inbox/task-reminders",
      {
        method: "POST",
        body: JSON.stringify({ taskId: "task-last", dueDate: "2026-12-21" }),
      },
    );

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
      receivedListener?.(
        notification({
          notificationType: "OTHER",
          taskId: "task-ignored",
          dueDate: "2026-12-24",
        }),
      );
      receivedListener?.(
        notification({
          notificationType: "TASK_REMINDER",
          taskId: "task-invalid-date",
          dueDate: "2026-02-30",
        }),
      );
    });

    await waitFor(() => expect(requestWithAuth).toHaveBeenCalledTimes(3));
    expect(requestWithAuth.mock.calls.slice(1).map(([, init]) => init?.body)).toEqual([
      JSON.stringify({ taskId: "task-received", dueDate: "2026-12-22" }),
      JSON.stringify({ taskId: "task-response", dueDate: "2026-12-23" }),
    ]);

    await act(async () => {
      unmount();
    });
    expect(removeReceived).toHaveBeenCalledTimes(1);
    expect(removeResponse).toHaveBeenCalledTimes(1);
  });

  it("does not attach native listeners before authentication", async () => {
    const requestWithAuth = createRequestMock();

    await renderHook(() => useNotificationInboxSync(requestWithAuth, false));

    expect(Notifications.setNotificationHandler).not.toHaveBeenCalled();
    expect(Notifications.addNotificationReceivedListener).not.toHaveBeenCalled();
    expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
    expect(Notifications.getLastNotificationResponseAsync).not.toHaveBeenCalled();
  });
});
