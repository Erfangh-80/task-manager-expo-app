import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";

import { NotificationSettingsScreen } from "../../src/features/notifications/screens/NotificationSettingsScreen";
import { I18nProvider } from "../../src/i18n/I18nProvider";

const mockRequestWithAuth = jest.fn();
let storedPreferences: { taskRemindersEnabled: boolean; reminderTime: string };

jest.mock("../../src/features/auth/state/AuthProvider", () => ({
  useAuth: () => ({ requestWithAuth: mockRequestWithAuth }),
}));

jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
}));

beforeEach(() => {
  storedPreferences = { taskRemindersEnabled: true, reminderTime: "09:00" };
  mockRequestWithAuth.mockReset().mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/v1/notifications/preferences" && !init?.method) {
      return { ...storedPreferences };
    }
    if (path === "/api/v1/notifications/preferences" && init?.method === "PATCH") {
      storedPreferences = { ...storedPreferences, ...JSON.parse(String(init.body)) };
      return { ...storedPreferences };
    }
    if (path.startsWith("/api/v1/tasks")) {
      return { items: [], page: 1, pageSize: 100, total: 0 };
    }
    throw new Error(`Unexpected request: ${path}`);
  });

  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
    status: "granted",
    granted: true,
    canAskAgain: true,
    expires: "never",
  } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({
    status: "granted",
    granted: true,
    canAskAgain: true,
    expires: "never",
  } as Awaited<ReturnType<typeof Notifications.requestPermissionsAsync>>);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  jest.mocked(Notifications.scheduleNotificationAsync).mockResolvedValue("notification-id");
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockResolvedValue(undefined);
});

describe("NotificationSettingsScreen", () => {
  it("loads server preferences and persists a new reminder time", async () => {
    await render(<NotificationSettingsScreen />, { wrapper: I18nProvider });

    await waitFor(() =>
      expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(true),
    );
    await fireEvent.press(screen.getByTestId("notification-reminder-time-12:00"));

    await waitFor(() =>
      expect(mockRequestWithAuth).toHaveBeenCalledWith(
        "/api/v1/notifications/preferences",
        { method: "PATCH", body: JSON.stringify({ reminderTime: "12:00" }) },
      ),
    );
    expect(storedPreferences.reminderTime).toBe("12:00");
  });

  it("cancels native reminders after disabling task reminders", async () => {
    await render(<NotificationSettingsScreen />, { wrapper: I18nProvider });
    await waitFor(() =>
      expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(true),
    );

    await fireEvent(
      screen.getByTestId("notification-reminders-enabled"),
      "valueChange",
      false,
    );

    await waitFor(() => expect(storedPreferences.taskRemindersEnabled).toBe(false));
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.getAllScheduledNotificationsAsync).toHaveBeenCalled();
  });

  it("asks the OS for permission only when the user enables reminders", async () => {
    storedPreferences.taskRemindersEnabled = false;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: "denied",
      granted: false,
      canAskAgain: true,
      expires: "never",
    } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({
      status: "denied",
      granted: false,
      canAskAgain: false,
      expires: "never",
    } as Awaited<ReturnType<typeof Notifications.requestPermissionsAsync>>);

    await render(<NotificationSettingsScreen />, { wrapper: I18nProvider });
    await waitFor(() =>
      expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(false),
    );

    await fireEvent(
      screen.getByTestId("notification-reminders-enabled"),
      "valueChange",
      true,
    );

    await waitFor(() =>
      expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1),
    );
    expect(mockRequestWithAuth).not.toHaveBeenCalledWith(
      "/api/v1/notifications/preferences",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(screen.getByTestId("notification-settings-feedback")).toBeTruthy();
  });
});
