import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { NotificationInboxScreen } from "../../src/features/notifications/screens/NotificationInboxScreen";
import type { NotificationInboxItem } from "../../src/features/notifications/types";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";

const inboxItem: NotificationInboxItem = {
  id: "notification-1",
  type: "TASK_REMINDER",
  taskId: "task-1",
  taskTitle: "Prepare release",
  dueDate: "2026-12-20",
  createdAt: "2026-12-19T09:00:00.000Z",
  readAt: null,
};

const listNotificationInbox = jest.fn();
const markNotificationRead = jest.fn();
const store = createTestPersonalStore({ listNotificationInbox, markNotificationRead });
const wrapper = withPersonalStore(store);

beforeEach(() => {
  listNotificationInbox.mockReset().mockResolvedValue({ items: [inboxItem], unreadCount: 1 });
  markNotificationRead.mockReset().mockResolvedValue({ ...inboxItem, readAt: "2026-12-20T09:00:00.000Z" });
});

describe("local NotificationInboxScreen", () => {
  it("loads persisted reminders and marks an item read through the injected store", async () => {
    await render(<NotificationInboxScreen />, { wrapper });

    await waitFor(() => expect(screen.getByText("Prepare release")).toBeTruthy());
    expect(screen.getByTestId("notification-inbox-item-notification-1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("notification-inbox-mark-read-notification-1"));

    await waitFor(() => expect(markNotificationRead).toHaveBeenCalledWith("notification-1"));
    expect(listNotificationInbox).toHaveBeenCalledWith({ limit: 100 });
    expect(screen.queryByTestId("notification-inbox-mark-read-notification-1")).toBeNull();
  });
});
