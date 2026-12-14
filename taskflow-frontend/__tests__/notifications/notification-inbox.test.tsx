import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { NotificationInboxScreen } from "../../src/features/notifications/screens/NotificationInboxScreen";
import { I18nProvider } from "../../src/i18n/I18nProvider";

const mockRequestWithAuth = jest.fn();

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: mockRequestWithAuth }),
}));

beforeEach(() => {
  mockRequestWithAuth.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/v1/notifications/inbox?limit=100") {
      return {
        items: [{
          id: "notification-1",
          type: "TASK_REMINDER",
          taskId: "task-1",
          taskTitle: "Prepare release",
          dueDate: "2026-12-20",
          createdAt: "2026-12-19T09:00:00.000Z",
          readAt: null,
        }],
        unreadCount: 1,
      };
    }
    if (path === "/api/v1/notifications/inbox/notification-1/read" && init?.method === "PATCH") {
      return {
        id: "notification-1",
        type: "TASK_REMINDER",
        taskId: "task-1",
        taskTitle: "Prepare release",
        dueDate: "2026-12-20",
        createdAt: "2026-12-19T09:00:00.000Z",
        readAt: "2026-12-20T09:00:00.000Z",
      };
    }
    throw new Error(`Unexpected request: ${path}`);
  });
});

describe("NotificationInboxScreen", () => {
  it("loads persisted reminders and marks an item read through authenticated HTTP", async () => {
    await render(<NotificationInboxScreen />, { wrapper: I18nProvider });

    await waitFor(() => expect(screen.getByText("Prepare release")).toBeTruthy());
    expect(screen.getByTestId("notification-inbox-item-notification-1")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("notification-inbox-mark-read-notification-1"));

    await waitFor(() =>
      expect(mockRequestWithAuth).toHaveBeenCalledWith(
        "/api/v1/notifications/inbox/notification-1/read",
        { method: "PATCH" },
      ),
    );
    expect(screen.queryByTestId("notification-inbox-mark-read-notification-1")).toBeNull();
  });
});
