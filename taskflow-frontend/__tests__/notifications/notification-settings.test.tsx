import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";

import { NotificationSettingsScreen } from "../../src/features/notifications/screens/NotificationSettingsScreen";
import { createTestPersonalStore, withPersonalStore } from "../helpers/local-store-provider";

let storedPreferences: { taskRemindersEnabled: boolean; reminderTime: string };
const getNotificationPreferences = jest.fn();
const updateNotificationPreferences = jest.fn();
const listTasks = jest.fn();
const store = createTestPersonalStore({
  getNotificationPreferences,
  updateNotificationPreferences,
  listTasks,
});
const wrapper = withPersonalStore(store);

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
  getNotificationPreferences.mockReset().mockImplementation(async () => ({ ...storedPreferences }));
  updateNotificationPreferences.mockReset().mockImplementation(async (patch: Partial<typeof storedPreferences>) => {
    storedPreferences = { ...storedPreferences, ...patch };
    return { ...storedPreferences };
  });
  listTasks.mockReset().mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 });

  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
    status: "granted", granted: true, canAskAgain: true, expires: "never",
  } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({
    status: "granted", granted: true, canAskAgain: true, expires: "never",
  } as Awaited<ReturnType<typeof Notifications.requestPermissionsAsync>>);
  jest.mocked(Notifications.getAllScheduledNotificationsAsync).mockResolvedValue([]);
  jest.mocked(Notifications.scheduleNotificationAsync).mockResolvedValue("notification-id");
  jest.mocked(Notifications.cancelScheduledNotificationAsync).mockResolvedValue(undefined);
});

describe("local NotificationSettingsScreen", () => {
  it("loads local preferences and persists a new reminder time", async () => {
    await render(<NotificationSettingsScreen />, { wrapper });

    await waitFor(() => expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(true));
    await fireEvent.press(screen.getByTestId("notification-reminder-time-12:00"));

    await waitFor(() => expect(updateNotificationPreferences).toHaveBeenCalledWith({ reminderTime: "12:00" }));
    expect(storedPreferences.reminderTime).toBe("12:00");
    expect(listTasks).toHaveBeenCalledWith({ page: 1, pageSize: 100 });
  });

  it("cancels native reminders after disabling task reminders", async () => {
    await render(<NotificationSettingsScreen />, { wrapper });
    await waitFor(() => expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(true));

    await fireEvent(screen.getByTestId("notification-reminders-enabled"), "valueChange", false);

    await waitFor(() => expect(storedPreferences.taskRemindersEnabled).toBe(false));
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.getAllScheduledNotificationsAsync).toHaveBeenCalled();
  });

  it("asks the operating system for permission only when the user enables reminders", async () => {
    storedPreferences.taskRemindersEnabled = false;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({
      status: "denied", granted: false, canAskAgain: true, expires: "never",
    } as Awaited<ReturnType<typeof Notifications.getPermissionsAsync>>);
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue({
      status: "denied", granted: false, canAskAgain: false, expires: "never",
    } as Awaited<ReturnType<typeof Notifications.requestPermissionsAsync>>);

    await render(<NotificationSettingsScreen />, { wrapper });
    await waitFor(() => expect(screen.getByTestId("notification-reminders-enabled").props.value).toBe(false));
    await fireEvent(screen.getByTestId("notification-reminders-enabled"), "valueChange", true);

    await waitFor(() => expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1));
    expect(updateNotificationPreferences).not.toHaveBeenCalled();
    expect(screen.getByTestId("notification-settings-feedback")).toBeTruthy();
  });
});
